/**
 * 全体の結線（Task 3.1）。
 * DOM 参照・イベント結線・初回描画・スプリッター永続化をここに集約する。
 * 各 adapter（editor / preview / storage / paperSize / splitter）は
 * このファイルからのみ組み立てられる。
 */

import { renderToTypesettingHtml } from '../core/markdown';
import { SAMPLE_MANUSCRIPT } from '../core/sampleManuscript';
import { initEditor } from './editor';
import { loadManuscript, saveManuscript, loadSplit, saveSplit } from './storage';
import { type PaperSize } from './storage';
import { applyPaperSize, initPaperSize, getPaperSize } from './paperSize';
import { exportEmaki } from './pdfExport';
import { initImageInput } from './imageInsert';
import { initUiChrome, notify } from './uiChrome';
import { debounce } from './debounce';
import { initSplitter } from './splitter';

// 使う人への知らせ（何が起きているかと、次にすること）
const UNSAVED =
  '原稿をこのブラウザに保存できませんでした。閉じると、新しく書いた分が消えます。画像を減らすか、文をコピーして残してください。';
const TAB_BLOCKED =
  '新しいタブを開けませんでした。ブラウザの設定で、このページのポップアップを許可してから、もう一度押してください。';
const BLANK = 'まだ何も書かれていません。文を書いてから押してください。';

/**
 * プレビュー DOM (.tategaki) を更新する。
 * preview.ts が未実装のため、ここで最小実装として保持する。
 */
function updatePreview(tategaki: HTMLElement, markdown: string): void {
  const html = renderToTypesettingHtml(markdown);
  tategaki.innerHTML = html;
  tategaki.toggleAttribute('data-empty', html === '');
}

/**
 * キャレットが、プレビューの何番目の塊（見出し・段落…）の何文字目にあるかを返す。
 * 手前だけを組んで数える（文字数の割合で決めると、末尾にまとまる画像データに引きずられて先頭へ寄る）。
 */
export function caretBlock(markdown: string, caret: number): { index: number; chars: number } {
  // 画像の中身は末尾にあって手前には無い。記法のまま文字として数えないよう、仮の行き先を付ける
  const head = markdown.slice(0, caret).replace(/(!\[[^\]]*\])\[[^\]]*\]/g, '$1(x)');
  const before = document.createElement('template');
  before.innerHTML = renderToTypesettingHtml(head);
  const blocks = before.content.children;
  const index = Math.max(0, blocks.length - 1);
  return { index, chars: blocks[index]?.textContent?.trimEnd().length ?? 0 };
}

/**
 * アプリ全体を初期化する。
 * index.html に DOM が既に存在することを前提とする。
 */
export function initApp(): void {
  // --- DOM 取得 ---
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea.editor');
  const tategaki = document.querySelector<HTMLElement>('.preview-pane > .tategaki');
  const container = document.querySelector<HTMLElement>('.app-main');
  const divider = document.querySelector<HTMLElement>('.pane-divider');
  const paperBtns = document.querySelectorAll<HTMLButtonElement>('.paper-btn[data-size]');
  const printBtn = document.querySelector<HTMLButtonElement>('.print-btn');
  const scrollBtn = document.querySelector<HTMLButtonElement>('.scroll-btn');

  // 必須 DOM が無ければ起動しない
  if (!textarea || !tategaki || !container || !divider) {
    return;
  }

  // --- 知らせ ---
  // 原稿をブラウザに残せているか。残せていないあいだは、ほかの知らせが済んだら UNSAVED に戻す
  let saved = true;
  const say = (message: string): void => notify(message || (saved ? '' : UNSAVED));

  // --- 初期表示（US-001）---
  // storage から復元。未保存であればサンプル原稿を使用する。
  let known = loadManuscript(); // このタブが最後に読んだ・残した原稿
  const initial = known ?? SAMPLE_MANUSCRIPT;
  textarea.value = initial;
  updatePreview(tategaki, initial);

  // --- 用紙サイズ初期化 ---
  // storage から復元し、body[data-paper] と @page { size } に反映する。
  // 適用済みサイズを単一情報源として受け取る。
  const initialSize = initPaperSize();

  // 現在の用紙サイズに合わせてボタンの aria-pressed を揃える
  const syncPaperBtns = (active: PaperSize): void => {
    paperBtns.forEach((btn) => {
      const isActive = btn.dataset.size === active;
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  };

  syncPaperBtns(initialSize);

  // --- 用紙サイズ切替ボタン ---
  paperBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const size = btn.dataset.size as PaperSize | undefined;
      if (size !== 'a5' && size !== 'b6') return;
      applyPaperSize(size);
      syncPaperBtns(size);
    });
  });

  // 白紙のまま刷らない
  const isBlank = (): boolean => {
    const blank = textarea.value.trim() === '';
    if (blank) say(BLANK);
    return blank;
  };

  // --- 印刷ボタン ---
  // ブラウザのネイティブ印刷は縦書きを複数ページに分割できないため、
  // 原稿と用紙サイズを sessionStorage に渡し、Vivliostyle 同梱の印刷タブ
  // (print.html) を新タブで開いて A5/B6 の忠実な複数ページ縦書き PDF にする。
  const openPrint = (): void => {
    if (isBlank()) return;
    try {
      // 先に消す: 画像が多くて入りきらないとき、前の原稿が残って古い中身で刷られるのを防ぐ
      sessionStorage.removeItem('tatemd:print:manuscript');
      sessionStorage.setItem('tatemd:print:paper', getPaperSize());
      sessionStorage.setItem('tatemd:print:manuscript', textarea.value);
    } catch {
      // 入りきらなかった原稿は、印刷タブがこのタブから直接読む（src/print/main.ts）
    }
    const printUrl = new URL('print.html', window.location.href).href;
    if (!window.open(printUrl, '_blank')) say(TAB_BLOCKED);
  };
  printBtn?.addEventListener('click', openPrint);

  // ⌘P / Ctrl+P も「印刷」と同じにする（ブラウザの印刷のままだと 1 ページ分で切れる）
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === 'p') {
      e.preventDefault();
      openPrint();
    }
  });

  // --- 長尺ボタン ---
  scrollBtn?.addEventListener('click', () => {
    if (!isBlank() && !exportEmaki()) say(TAB_BLOCKED);
  });

  // --- 画像挿入（ドラッグ&ドロップ・ペースト・「画像」ボタン）---
  // ローカル画像を縮小して data URL でカーソル位置に埋め込む（完全クライアントサイド）。
  const imageInput = initImageInput(textarea, say);
  const imageBtn = document.querySelector<HTMLButtonElement>('.image-btn');
  const imageFile = document.querySelector<HTMLInputElement>('.image-input');
  if (imageBtn && imageFile) {
    imageBtn.addEventListener('click', () => imageFile.click());
    imageFile.addEventListener('change', () => {
      // 入れ終えたら書く欄へ戻し、続きをそのまま書けるようにする
      void imageInput.insertFiles(imageFile.files).then(() => textarea.focus());
      imageFile.value = ''; // 同じファイルを連続選択できるようにリセット
    });
  }

  // --- 編集位置 → プレビュー スクロール同期 ---
  // キャレットの手前の字が枠の外なら、枠の真ん中へ寄せる。
  // 既に見えている場合は動かさない（タイプ中に画面が揺れないように）。
  const syncPreviewToCaret = (): void => {
    const { index, chars } = caretBlock(textarea.value, textarea.selectionStart);
    const block = tategaki.children[Math.min(index, tategaki.children.length - 1)];
    const range = document.createRange();
    if (!block || typeof range.getBoundingClientRect !== 'function') return; // jsdom は未対応

    let spot = block.getBoundingClientRect(); // 字の無い塊（画像・区切り線）は塊ごと
    let rest = Math.min(chars, block.textContent?.trimEnd().length ?? 0);
    const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (rest > 0 && texts.nextNode()) {
      const text = texts.currentNode as Text;
      if (rest <= text.length) {
        range.setStart(text, rest - 1);
        range.setEnd(text, rest);
        spot = range.getBoundingClientRect();
      }
      rest -= text.length;
    }

    const pane = tategaki.getBoundingClientRect();
    if (spot.left >= pane.left && spot.right <= pane.right) return;
    tategaki.scrollBy({
      left: (spot.left + spot.right - pane.left - pane.right) / 2,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  // 縦のホイールでも読み進められるように、横の動きに読みかえる（表などで縦にも余りがあるときは任せる）
  tategaki.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (tategaki.scrollHeight > tategaki.clientHeight + 1) return;
      e.preventDefault();
      tategaki.scrollLeft -= e.deltaY;
    },
    { passive: false },
  );

  // --- 入力結線（editor → preview / storage）---
  // プレビュー更新: 150ms デバウンス（更新後にキャレット位置へ追従）
  const debouncedPreview = debounce((md: string) => {
    updatePreview(tategaki, md);
    syncPreviewToCaret();
    // 入れたばかりの画像は後から大きさが決まり、その先の文がずれるので、寄せ直す
    tategaki.querySelectorAll('img').forEach((img) => {
      if (!img.complete) img.addEventListener('load', syncPreviewToCaret, { once: true });
    });
  }, 150);

  // 残っている原稿が、このタブの知らない文になっていたら、別のタブが書きかえている。
  // 黙って上書きせず、どちらを残すか選んでもらう
  const clash = document.querySelector<HTMLElement>('.clash');
  const checkClash = (): boolean => {
    const stored = loadManuscript();
    if (stored === null || stored === textarea.value) known = stored;
    const clashing = stored !== known;
    if (clash) clash.hidden = !clashing;
    return clashing;
  };
  window.addEventListener('storage', checkClash);

  // 保存: 500ms デバウンス。残せなくなった・また残せたときだけ知らせる
  const debouncedSave = debounce((md: string) => {
    if (checkClash()) return;
    const wasSaved = saved;
    saved = saveManuscript(md);
    if (saved) known = md;
    if (saved !== wasSaved) say('');
  }, 500);

  clash?.querySelector('.clash-theirs')?.addEventListener('click', () => {
    textarea.value = loadManuscript() ?? textarea.value;
    checkClash();
    textarea.dispatchEvent(new Event('input')); // 縦書きを組み直す
    textarea.focus();
  });
  clash?.querySelector('.clash-mine')?.addEventListener('click', () => {
    known = loadManuscript(); // 別のタブの文を見たうえで、上書きする
    debouncedSave(textarea.value);
    debouncedSave.flush();
    textarea.focus();
  });

  // 書いてすぐ閉じる・ほかのアプリへ移るときは、500ms を待たずに保存する
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') debouncedSave.flush();
  });
  window.addEventListener('pagehide', debouncedSave.flush);
  // 残せていない・別のタブの文と食い違ったまま閉じようとしたら、ブラウザの確認を出す
  window.addEventListener('beforeunload', (e) => {
    debouncedSave.flush();
    if (!saved || checkClash()) e.preventDefault();
  });

  initEditor(textarea, (value: string) => {
    debouncedPreview(value);
    debouncedSave(value);
  });

  // キャレット移動（テキスト変更なし）でもプレビューを追従させる
  const debouncedCaretSync = debounce(syncPreviewToCaret, 120);
  textarea.addEventListener('keyup', debouncedCaretSync);
  textarea.addEventListener('click', debouncedCaretSync);

  // --- スプリッター（main.ts から移設）---
  initSplitter(container, divider, {
    min: 160,
    initial: loadSplit(),
    onChange: saveSplit,
  });

  // --- 使い方・初回の案内・表示の切り替え ---
  initUiChrome();
}

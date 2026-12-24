/**
 * 印刷タブのエントリ（src/print）。
 *
 * 役割: メインアプリが sessionStorage に渡した原稿と用紙サイズを受け取り、
 * Vivliostyle（CLI と同一の縦書き忠実エンジン）で A5/B6 の複数ページ縦書きに組版し、
 * 印刷ダイアログを開く（テキスト選択可能・ラスタ化なし）。
 *
 * @vivliostyle/core はこの印刷エントリにだけバンドルされる（メイン本体は軽いまま）。
 * 外部 CDN は使わず同梱＝オフライン動作・外部送信なし。
 */

import { printHTML } from '@vivliostyle/core';
import { renderToTypesettingHtml } from '../core/markdown';
import { buildPagedDocument, type PaperSize } from '../core/pagedDocument';
// 縦書き組版 CSS を文字列として取り込み、Vivliostyle 用ドキュメントに埋め込む
import verticalCss from '../styles/vertical.css?inline';

const MANUSCRIPT_KEY = 'tatemd:print:manuscript';
const PAPER_KEY = 'tatemd:print:paper';

/** いまの様子を画面に出す。action があれば、次に押すボタンも出す。 */
function setStatus(title: string, note: string, action?: { label: string; run: () => void }): void {
  document.getElementById('status-title')!.textContent = title;
  document.getElementById('status-note')!.textContent = note;
  const button = document.getElementById('status-action') as HTMLButtonElement;
  button.hidden = !action;
  if (!action) return;
  button.textContent = action.label;
  button.onclick = action.run;
}

/** 渡された原稿。画像が多くて sessionStorage に入りきらなかったときは、開いた元のタブから直接読む。 */
function readManuscript(): string | null {
  try {
    const opener = window.opener as Window | null;
    return (
      sessionStorage.getItem(MANUSCRIPT_KEY) ??
      opener?.document.querySelector<HTMLTextAreaElement>('textarea.editor')?.value ??
      null
    );
  } catch {
    return null; // 元のタブが別のサイトへ移っていた等
  }
}

function start(): void {
  const manuscript = readManuscript();
  const paper = (sessionStorage.getItem(PAPER_KEY) as PaperSize | null) ?? 'a5';

  if (manuscript == null) {
    setStatus('印刷する原稿がありません', 'TATEmd で文を書いてから「印刷」を押してください。', {
      label: 'TATEmd を開く',
      run: () => location.assign('./'),
    });
    return;
  }

  const htmlDoc = buildPagedDocument({
    bodyHtml: renderToTypesettingHtml(manuscript),
    css: verticalCss,
    paper,
  });

  const doPrint = (): void => {
    setStatus(
      '縦書きのページを組んでいます…',
      'できあがると、印刷の画面が開きます。長い原稿では少し時間がかかります。',
    );
    printHTML(htmlDoc, {
      title: 'TATEmd',
      hideIframe: true,
      removeIframe: true,
      // Vivliostyle が全ページの組版を終えたら印刷ダイアログを開く
      printCallback: (iframeWin: Window) => {
        iframeWin.print();
        setStatus(
          '印刷の画面を開きました',
          'PDF にするときは、送信先で「PDF に保存」を選びます。',
          { label: 'もう一度開く', run: doPrint },
        );
      },
      errorCallback: (message: string) => {
        console.error('TATEmd: 組版に失敗しました', message);
        setStatus(
          'ページを組めませんでした',
          '続けて失敗するときは、原稿の画像を減らすと組めることがあります。',
          { label: 'もう一度組む', run: doPrint },
        );
      },
    });
  };

  doPrint();
}

start();

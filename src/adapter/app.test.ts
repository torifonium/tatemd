// @vitest-environment jsdom
/**
 * app.ts（全体結線）のスモークテスト。
 * index.html 相当の最小 DOM を組み立てて initApp() を呼び、
 * 主要な結線が期待どおりに動くことを確認する。
 */

import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { caretBlock, initApp } from './app';

// テスト用の最小 DOM を組み立てる
function buildDom(): void {
  document.body.innerHTML = `
    <header class="app-header">
      <h1 class="app-title">TATEmd</h1>
      <div class="app-actions">
        <button type="button" class="paper-btn" data-size="a5" aria-pressed="true">A5</button>
        <button type="button" class="paper-btn" data-size="b6" aria-pressed="false">B6</button>
        <button type="button" class="print-btn">印刷</button>
      </div>
    </header>
    <main class="app-main">
      <textarea class="editor" spellcheck="false"></textarea>
      <div class="pane-divider" role="separator" aria-orientation="vertical" tabindex="0"></div>
      <section class="preview-pane">
        <div class="tategaki"></div>
      </section>
    </main>
    <div class="clash" hidden>
      <button type="button" class="clash-theirs"></button>
      <button type="button" class="clash-mine"></button>
    </div>
    <div class="notice" hidden><p class="notice-text"></p></div>
  `;
  // body に data-paper を設定（index.html に準拠）
  document.body.dataset.paper = 'a5';
}

// localStorage をリセットする（テスト間の干渉防止）
function clearStorage(): void {
  try {
    localStorage.clear();
  } catch {
    // jsdom で localStorage が使えない場合は無視
  }
}

describe('initApp()', () => {
  beforeEach(() => {
    buildDom();
    clearStorage();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.dispatchEvent(new Event('pagehide')); // 保存待ちの文を、次のテストに持ち越さない
    clearStorage();
    sessionStorage.clear();
  });

  it('例外を投げずに起動できる', () => {
    expect(() => initApp()).not.toThrow();
  });

  it('初回に .tategaki の innerHTML がサンプル原稿で埋まる', () => {
    initApp();
    const tategaki = document.querySelector<HTMLElement>('.preview-pane > .tategaki');
    expect(tategaki).not.toBeNull();
    expect(tategaki!.innerHTML.length).toBeGreaterThan(0);
  });

  // B-1 退行防止: core はラッパを返さないので .tategaki は常に 1 つ（二重ラップしない）
  it('.tategaki は二重にならず 1 つだけ', () => {
    initApp();
    expect(document.querySelectorAll('.tategaki').length).toBe(1);
  });

  it('textarea に input を発火すると 150ms 後に .tategaki が更新される', async () => {
    vi.useFakeTimers();
    initApp();

    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.editor')!;
    const tategaki = document.querySelector<HTMLElement>('.preview-pane > .tategaki')!;

    // 初回描画の innerHTML を記録
    const before = tategaki.innerHTML;

    // textarea の値を変更して input イベントを発火
    textarea.value = '# テスト見出し\n\nテスト段落';
    textarea.dispatchEvent(new Event('input'));

    // 150ms 未満では更新されない
    vi.advanceTimersByTime(100);
    expect(tategaki.innerHTML).toBe(before);

    // 150ms 経過で更新される
    vi.advanceTimersByTime(50);
    expect(tategaki.innerHTML).not.toBe(before);
    expect(tategaki.innerHTML).toContain('テスト見出し');
  });

  it('.paper-btn[data-size="b6"] をクリックすると body.dataset.paper が "b6" になる', () => {
    initApp();
    const b6btn = document.querySelector<HTMLButtonElement>('.paper-btn[data-size="b6"]')!;
    b6btn.click();
    expect(document.body.dataset.paper).toBe('b6');
  });

  it('.paper-btn[data-size="b6"] をクリックすると aria-pressed が更新される', () => {
    initApp();
    const a5btn = document.querySelector<HTMLButtonElement>('.paper-btn[data-size="a5"]')!;
    const b6btn = document.querySelector<HTMLButtonElement>('.paper-btn[data-size="b6"]')!;

    b6btn.click();

    expect(b6btn.getAttribute('aria-pressed')).toBe('true');
    expect(a5btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('.print-btn クリックで原稿と用紙を sessionStorage に渡し印刷タブを開く', () => {
    // jsdom は window.open 未実装のためスタブを差す
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    initApp();
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.editor')!;
    textarea.value = '# 見出し\n本文';
    const printBtn = document.querySelector<HTMLButtonElement>('.print-btn')!;
    printBtn.click();

    expect(sessionStorage.getItem('tatemd:print:manuscript')).toBe('# 見出し\n本文');
    expect(sessionStorage.getItem('tatemd:print:paper')).toBe('a5');
    expect(openSpy).toHaveBeenCalledOnce();
    // print.html を新タブで開く
    const [url, target] = openSpy.mock.calls[0];
    expect(String(url)).toContain('print.html');
    expect(target).toBe('_blank');
    openSpy.mockRestore();
  });

  it('入力後 500ms で原稿が保存される', async () => {
    vi.useFakeTimers();
    initApp();

    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.editor')!;
    const newText = '新しい原稿テキスト';

    textarea.value = newText;
    textarea.dispatchEvent(new Event('input'));

    // 500ms 未満ではまだ保存されない
    vi.advanceTimersByTime(499);
    const { loadManuscript } = await import('./storage');
    expect(loadManuscript()).not.toBe(newText);

    // 500ms 経過後に保存される
    vi.advanceTimersByTime(1);
    expect(loadManuscript()).toBe(newText);
  });

  it('localStorage が throw する状況でも initApp が例外を投げない', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => initApp()).not.toThrow();
  });

  // textarea に書いて input を発火する
  const write = (text: string): void => {
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.editor')!;
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
  };
  const noticeText = (): string => {
    const band = document.querySelector<HTMLElement>('.notice')!;
    return band.hidden ? '' : band.textContent!.trim();
  };
  const quotaExceeded = (): void => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
  };

  it('ページを離れるときは 500ms を待たずに保存する', async () => {
    vi.useFakeTimers();
    initApp();
    write('書いてすぐ閉じた文');
    window.dispatchEvent(new Event('pagehide'));

    const { loadManuscript } = await import('./storage');
    expect(loadManuscript()).toBe('書いてすぐ閉じた文');
  });

  it('保存できないあいだは画面で知らせ、また残せたら消す', () => {
    vi.useFakeTimers();
    initApp();
    quotaExceeded();
    write('大きな原稿');
    vi.advanceTimersByTime(500);
    expect(noticeText()).toContain('保存できませんでした');

    vi.restoreAllMocks();
    write('小さな原稿');
    vi.advanceTimersByTime(500);
    expect(noticeText()).toBe('');
  });

  describe('同じ原稿を、別のタブでも書いたとき', () => {
    const KEY = 'tatemd.manuscript.v1';
    const asking = (): boolean => !document.querySelector<HTMLElement>('.clash')!.hidden;
    const choose = (which: 'theirs' | 'mine'): void =>
      document.querySelector<HTMLButtonElement>(`.clash-${which}`)!.click();

    beforeEach(() => {
      vi.useFakeTimers();
      initApp();
      write('この画面の文');
      vi.advanceTimersByTime(500);
      // 別のタブが保存した
      localStorage.setItem(KEY, '別のタブの文');
    });

    it('変わったことを知らせ、選ぶまでは続きを書いても上書きしない', () => {
      expect(asking()).toBe(false);
      window.dispatchEvent(new StorageEvent('storage'));
      expect(asking()).toBe(true);

      write('この画面の文の続き');
      vi.advanceTimersByTime(500);
      expect(localStorage.getItem(KEY)).toBe('別のタブの文');
      expect(asking()).toBe(true);
    });

    it('知らせが届いていなくても、保存の前に気づく', () => {
      write('この画面の文の続き');
      vi.advanceTimersByTime(500);
      expect(localStorage.getItem(KEY)).toBe('別のタブの文');
      expect(asking()).toBe(true);
    });

    it('別のタブの文を選ぶと、書く欄と縦書きがその文になる', () => {
      window.dispatchEvent(new StorageEvent('storage'));
      choose('theirs');
      vi.advanceTimersByTime(500);
      expect(asking()).toBe(false);
      expect(document.querySelector<HTMLTextAreaElement>('textarea.editor')!.value).toBe('別のタブの文');
      expect(document.querySelector('.tategaki')!.textContent).toContain('別のタブの文');
      expect(localStorage.getItem(KEY)).toBe('別のタブの文');
    });

    it('この画面の文を選ぶと、その文が残り、続きもまた自動で保存される', () => {
      write('この画面の文の続き');
      window.dispatchEvent(new StorageEvent('storage'));
      choose('mine');
      expect(asking()).toBe(false);
      expect(localStorage.getItem(KEY)).toBe('この画面の文の続き');

      write('さらに続き');
      vi.advanceTimersByTime(500);
      expect(localStorage.getItem(KEY)).toBe('さらに続き');
    });

    it('同じ文に戻れば、知らせは消える', () => {
      window.dispatchEvent(new StorageEvent('storage'));
      write('別のタブの文');
      vi.advanceTimersByTime(500);
      expect(asking()).toBe(false);
    });

    it('選ばずに閉じようとしたら、確認を出す', () => {
      const leave = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leave);
      expect(leave.defaultPrevented).toBe(true);
    });
  });

  it('原稿が大きくて印刷タブに渡しきれないとき、前の原稿を残さずにタブを開く', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(window);
    initApp();
    sessionStorage.setItem('tatemd:print:manuscript', '前に刷った原稿');
    quotaExceeded();
    document.querySelector<HTMLButtonElement>('.print-btn')!.click();

    expect(sessionStorage.getItem('tatemd:print:manuscript')).toBeNull();
    expect(openSpy).toHaveBeenCalledOnce();
  });

  it('空のまま印刷を押すと、白紙を開かずに知らせる', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(window);
    initApp();
    write('');
    document.querySelector<HTMLButtonElement>('.print-btn')!.click();

    expect(openSpy).not.toHaveBeenCalled();
    expect(noticeText()).toContain('まだ何も書かれていません');
  });
});

describe('caretBlock()', () => {
  const md = '# 題\n\n一つ目の段落。\n\n![絵][tatemd-img1]\n二つ目の段落。\n';
  const image = `\n[tatemd-img1]: data:image/webp;base64,${'A'.repeat(100000)}\n`;

  it('末尾の画像データの大きさに左右されず、キャレットのある塊と文字数を返す', () => {
    const caret = md.indexOf('段落。', md.indexOf('二つ目'));
    expect(caretBlock(md + image, caret)).toEqual({ index: 2, chars: '二つ目の'.length + 1 });
  });

  it('先頭では最初の塊を返す', () => {
    expect(caretBlock(md, 0)).toEqual({ index: 0, chars: 0 });
  });
});

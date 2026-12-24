/**
 * UI クローム（使い方・初回の案内・知らせ・狭い画面の表示切り替え）の結線。
 * いずれも完全クライアントサイド。初回の案内は localStorage で「初回だけ」表示する。
 */

import { loadManuscript } from './storage';

const ONBOARDED_KEY = 'tatemd:onboarded';

function isOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return false; // localStorage 不可な環境では毎回出すより、出さない方が安全側…ではないが
  }
}

function markOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_KEY, '1');
  } catch {
    /* 容量超過等は無視（ヒントが再表示されるだけ） */
  }
}

/** 使い方を ? ボタンで開き、閉じるボタン・背景クリック・Escape で閉じる。 */
function initHelp(): void {
  const openBtn = document.querySelector<HTMLButtonElement>('.help-btn');
  const dialog = document.querySelector<HTMLDialogElement>('dialog.help');
  if (!openBtn || !dialog) return;

  // フォーカスの閉じ込め・Escape・元のボタンへ戻すのは <dialog> に任せる
  openBtn.addEventListener('click', () => dialog.showModal());
  dialog.querySelector('.help-close')?.addEventListener('click', () => dialog.close());
  // 背景（カード外）クリックで閉じる
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

/** 初めて開いたとき（見本の文が出ているとき）だけ案内を出す。「わかった」か、書き始めたら、次回から出さない。 */
function initOnboarding(): void {
  const band = document.querySelector<HTMLElement>('.hint-band');
  if (!band || isOnboarded() || loadManuscript() !== null) return;

  band.hidden = false;
  const hide = (): void => {
    band.hidden = true;
    markOnboarded();
  };
  band.querySelector('.hint-close')?.addEventListener('click', hide);
  document.querySelector('.editor')?.addEventListener('input', hide, { once: true });
}

/** 画面の下に知らせを出す。空文字で消す。 */
export function notify(message: string): void {
  const band = document.querySelector<HTMLElement>('.notice');
  const text = band?.querySelector('.notice-text');
  if (!band || !text) return;
  text.textContent = message;
  band.hidden = message === '';
}

/** 幅の狭い画面で、書く欄と縦書きのどちらを見せるかを切り替える（広い画面では両方見える）。 */
function initViewSwitch(): void {
  const btns = document.querySelectorAll<HTMLButtonElement>('.view-btn');
  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      document.body.dataset.view = btn.dataset.view;
      btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });
}

/** 使い方・初回の案内・知らせ・表示の切り替えを初期化する。 */
export function initUiChrome(): void {
  initHelp();
  initOnboarding();
  initViewSwitch();
  document.querySelector('.notice-close')?.addEventListener('click', () => notify(''));
}

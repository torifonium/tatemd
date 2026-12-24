/**
 * 汎用デバウンス。
 * 連続呼び出し中は最後の呼び出しから ms 経過後に fn を1回だけ実行する。
 * 引数は最後の呼び出し時のものが渡される。
 */

// キャンセル・即時実行つきデバウンス関数の型
export type DebouncedFn<A extends unknown[]> = {
  (...args: A): void;
  cancel(): void;
  flush(): void;
};

export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): DebouncedFn<A> {
  // ReturnType<typeof setTimeout> を使い、Node/ブラウザ双方の型に依存しない
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: (() => void) | undefined;

  const debounced = (...args: A): void => {
    // 前のタイマーをリセットして最後の呼び出し基準でカウントし直す
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    pending = () => fn(...args);
    timer = setTimeout(debounced.flush, ms);
  };

  // 未発火のタイマーを明示的にキャンセルするメソッド
  debounced.cancel = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    pending = undefined;
  };

  // 未発火の呼び出しがあれば、待たずに今すぐ実行するメソッド
  debounced.flush = (): void => {
    const run = pending;
    debounced.cancel();
    run?.();
  };

  return debounced;
}

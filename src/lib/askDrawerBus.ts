"use client";

export interface OpenAskDrawerEventDetail {
  question?: string;
}

const EVENT_NAME = "git-explorer:open-ask-drawer";

export function triggerAskDrawer(question?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<OpenAskDrawerEventDetail>(EVENT_NAME, {
      detail: { question },
    })
  );
}

export function subscribeAskDrawer(
  handler: (detail: OpenAskDrawerEventDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (ev: Event) => {
    handler((ev as CustomEvent<OpenAskDrawerEventDetail>).detail ?? {});
  };
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}

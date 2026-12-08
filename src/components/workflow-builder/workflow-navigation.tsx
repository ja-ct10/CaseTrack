"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { CircleAlert } from "lucide-react";
import { useConfirmation, type ConfirmAction } from "../shared";

type Draft = { label: string; discard?: () => void; scope?: string };
type HistoryNavigation = EventTarget & {
  traverseTo: (key: string) => { committed: Promise<unknown> };
};
type TraverseEvent = Event & {
  navigationType: string;
  hashChange: boolean;
  destination: { sameDocument: boolean; key: string; url: string };
};

const DraftNavigation = createContext<{
  registerDraft: (id: string, draft: Draft) => void;
  clearDraft: (id: string) => void;
  leave: (
    action: ConfirmAction,
    selection?: string,
    returnFocus?: HTMLElement | null,
  ) => void;
  followLink: (
    event: { preventDefault: () => void },
    action: ConfirmAction,
  ) => boolean;
} | null>(null);

function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

export function DraftNavigationProvider({ children }: { children: ReactNode }) {
  const drafts = useRef(new Map<string, Draft>());
  const replay = useRef("");
  const { requestConfirmation, isConfirming } = useConfirmation();
  const registerDraft = useCallback((id: string, draft: Draft) => {
    if (!drafts.current.size)
      window.addEventListener("beforeunload", beforeUnload);
    drafts.current.set(id, draft);
  }, []);
  const clearDraft = useCallback((id: string) => {
    drafts.current.delete(id);
    if (!drafts.current.size)
      window.removeEventListener("beforeunload", beforeUnload);
  }, []);

  const leave = useCallback(
    (
      action: ConfirmAction,
      selection?: string,
      returnFocus?: HTMLElement | null,
    ) => {
      if (isConfirming()) return;
      const affected = Array.from(drafts.current.entries()).filter(
        ([id, draft]) =>
          !selection || selection === id || selection === draft.scope,
      );
      if (!affected.length) {
        void action();
        return;
      }
      const labels = Array.from(
        new Set(affected.map(([, { label }]) => label)),
      );
      const editors = new Intl.ListFormat("en").format(labels);
      requestConfirmation({
        title: "Discard unsaved changes?",
        description: `Your unsaved changes to ${editors} will be lost if you continue.`,
        variant: "destructive",
        icon: CircleAlert,
        iconTone: "warning",
        cancelLabel: "Keep editing",
        confirmLabel: "Discard changes",
        returnFocus,
        onConfirm: async () => {
          const result = await action();
          if (result && !result.ok) return result;
          for (const [id] of affected) {
            drafts.current.get(id)?.discard?.();
            clearDraft(id);
          }
          return result;
        },
      });
    },
    [clearDraft, isConfirming, requestConfirmation],
  );

  const followLink = useCallback(
    (event: { preventDefault: () => void }, action: ConfirmAction) => {
      if (!drafts.current.size && !isConfirming()) return false;
      event.preventDefault();
      leave(action);
      return true;
    },
    [isConfirming, leave],
  );

  useEffect(() => {
    const navigation = (window as Window & { navigation?: HistoryNavigation })
      .navigation;
    const onTraverse = (event: Event) => {
      const { navigationType, destination, hashChange } =
        event as TraverseEvent;
      if (
        navigationType !== "traverse" ||
        !destination.sameDocument ||
        hashChange ||
        destination.url === window.location.href ||
        !event.cancelable ||
        !drafts.current.size ||
        destination.key === replay.current
      )
        return;
      event.preventDefault();
      leave(async () => {
        if (!navigation) return;
        replay.current = destination.key;
        try {
          await navigation.traverseTo(destination.key).committed;
        } finally {
          replay.current = "";
        }
      });
    };
    navigation?.addEventListener("navigate", onTraverse);
    return () => {
      navigation?.removeEventListener("navigate", onTraverse);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [leave]);

  const value = useMemo(
    () => ({ registerDraft, clearDraft, leave, followLink }),
    [registerDraft, clearDraft, leave, followLink],
  );
  return (
    <DraftNavigation.Provider value={value}>
      {children}
    </DraftNavigation.Provider>
  );
}

export function useDraftNavigation() {
  const context = useContext(DraftNavigation);
  if (!context) throw new Error("DraftNavigationProvider is required.");
  return context;
}

export function useUnsavedDraft(
  dirty: boolean,
  label: string,
  discard?: () => void,
  scope?: string,
) {
  const id = useId();
  const { registerDraft, clearDraft, leave } = useDraftNavigation();
  useLayoutEffect(() => {
    if (!dirty) return;
    registerDraft(id, { label, discard, scope });
    return () => clearDraft(id);
  }, [dirty, label, discard, scope, id, registerDraft, clearDraft]);
  return {
    clearDraft: () => clearDraft(id),
    dismiss: (action: ConfirmAction) => leave(action, id),
  };
}

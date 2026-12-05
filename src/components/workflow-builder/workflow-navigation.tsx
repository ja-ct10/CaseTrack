"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

const LEAVE_MESSAGE = "Discard unsaved workflow changes?";
const WorkflowNavigation = createContext<{
  setDirty: (dirty: boolean) => void;
  confirmLeave: () => boolean;
} | null>(null);

export function WorkflowNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const dirty = useRef(false);
  const value = useMemo(
    () => ({
      setDirty: (value: boolean) => {
        dirty.current = value;
      },
      confirmLeave: () => !dirty.current || window.confirm(LEAVE_MESSAGE),
    }),
    [],
  );
  return (
    <WorkflowNavigation.Provider value={value}>
      {children}
    </WorkflowNavigation.Provider>
  );
}

export function useWorkflowNavigation() {
  const context = useContext(WorkflowNavigation);
  if (!context) throw new Error("WorkflowNavigationProvider is required.");
  return context;
}

export function useWorkflowDraftGuard(dirty: boolean) {
  const { setDirty, confirmLeave } = useWorkflowNavigation();
  useEffect(() => {
    setDirty(dirty);
    if (!dirty) return;

    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onTraverse = (event: Event) => {
      const navigation = event as Event & {
        navigationType: string;
        destination: { sameDocument: boolean; url: string };
      };
      if (
        navigation.navigationType === "traverse" &&
        navigation.destination.sameDocument &&
        navigation.destination.url !== window.location.href &&
        event.cancelable &&
        !confirmLeave()
      )
        event.preventDefault();
    };
    const navigation = (window as Window & { navigation?: EventTarget })
      .navigation;
    window.addEventListener("beforeunload", onUnload);
    navigation?.addEventListener("navigate", onTraverse);
    return () => {
      setDirty(false);
      window.removeEventListener("beforeunload", onUnload);
      navigation?.removeEventListener("navigate", onTraverse);
    };
  }, [dirty, setDirty, confirmLeave]);
  return { confirmLeave, clearDirty: () => setDirty(false) };
}

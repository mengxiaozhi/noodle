import { useEffect, useRef, useState } from "react";
import { Menu, PanelRightOpen, X } from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { useT } from "~/i18n";
import { Sidebar } from "./Sidebar";
import { ContextPanel } from "./ContextPanel";

export function WorkspaceNav() {
  const { pathname } = useLocation();
  const t = useT();
  const [view, setView] = useState<"menu" | "details" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const feed = pathname === "/" || pathname.startsWith("/actor/");
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);
  function open(section: "menu" | "details") {
    setView(section);
    dialog.current?.showModal();
  }
  return (
    <>
      <div className="desktop-navigation">
        <Sidebar />
      </div>
      <header className="mobile-bar">
        <button type="button" aria-label={t("Open menu")} onClick={() => open("menu")}>
          <Menu size={20} />
        </button>
        <strong>mzx noodle</strong>
        {feed && (
          <button type="button" aria-label={t("Details")} onClick={() => open("details")}>
            <PanelRightOpen size={20} />
          </button>
        )}
      </header>
      <dialog
        className="mobile-panel"
        data-view={view}
        ref={dialog}
        onClose={() => setView(null)}
        aria-label={t(view === "menu" ? "Main navigation" : "Details")}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            dialog.current?.close();
          }
        }}
        onClick={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as Element).closest("a,.agent-item,.stage-clickable")
          ) {
            dialog.current?.close();
          }
        }}
      >
        <button
          className="drawer-close"
          type="button"
          aria-label={t("Close")}
          onClick={() => dialog.current?.close()}
        >
          <X size={18} />
        </button>
        {view && (view === "menu" ? <Sidebar /> : <ContextPanel />)}
      </dialog>
    </>
  );
}

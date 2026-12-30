import { createContext, useContext, useEffect, useState, useMemo } from "react";
import type { ReactNode } from "react";
import { Languages } from "lucide-react";
import messages from "./zh-TW.json";

type Language = "zh-TW" | "en";
const key = "noodle.language";
const LanguageContext = createContext<{ language: Language; change: (value: Language) => void }>({
  language: "en",
  change: () => {
    /* Standalone components have no preference store. */
  },
});

function initialLanguage(): Language {
  try {
    if (localStorage.getItem(key) === "en") {
      return "en";
    }
  } catch {
    // Private browsing can disable storage.
  }
  return "zh-TW";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, change] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(key, language);
    } catch {
      // Keep the in-memory selection for this tab.
    }
  }, [language]);
  const value = useMemo(() => ({ language, change }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

const translations = new Map<string, string>(Object.entries(messages));
const chinese = (text: string) => translations.get(text) ?? text;
const english = (text: string) => text;

export function useT() {
  return useContext(LanguageContext).language === "zh-TW" ? chinese : english;
}

export function LanguagePicker() {
  const { language, change } = useContext(LanguageContext);
  const t = useT();
  return (
    <label className="language-picker">
      <Languages size={16} />
      {t("Language")}
      <select value={language} onChange={(e) => change(e.target.value === "en" ? "en" : "zh-TW")}>
        <option value="zh-TW">繁體中文</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

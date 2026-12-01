// Letter spacing for the app's text, which Paseo's Settings → Appearance doesn't offer: interface text and code apart, each in
// hundredths of its own font size.
import { Platform } from "react-native";
import type { DomElement, WebDocument } from "./dom";

declare const document: WebDocument;

// Paseo's own split (apply-root-font.web.ts): code, diff and terminal surfaces carry [data-pmono]; markdown code and pre count as code
// too. Set on every element rather than inherited, so the em follows each element's own size, and because form fields and some of
// Paseo's text reset it to normal. Zero specificity (:where), so text that sets its own spacing keeps it. Two plain rules, the code one
// later and so winning, rather than one with :not([data-pmono] *): that form defeats the browser's fast ancestor check and cost ~3.5ms
// of style work per sidebar hover; these two measure ~0.1ms. (Set once on the roots and inherited was cheaper still, but fields and
// sidebar titles kept "normal".)
const CODE = "[data-pmono], [data-pmono] *, code, code *, pre, pre *, kbd, samp";
const UI_RULE = (em: number) => `:where(#root, #overlay-root) * { letter-spacing: ${em}em; }`;
const CODE_RULE = (em: number) => `:where(#root, #overlay-root) :where(${CODE}) { letter-spacing: ${em ? `${em}em` : "normal"}; }`;

let style: DomElement | undefined;

/** Sets the spacing (hundredths of an em; 0 leaves the font's own); no rules when both are 0. */
export function setLetterSpacing(ui: number, code: number) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  // With only the UI spacing set, code still needs its rule, to take back the font's own spacing.
  const css = ui || code ? [ui ? UI_RULE(ui / 100) : "", CODE_RULE(code / 100)].filter(Boolean).join("\n") : "";
  if (!css) {
    style?.remove();
    style = undefined;
    return;
  }
  if (!style) {
    style = document.createElement("style");
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

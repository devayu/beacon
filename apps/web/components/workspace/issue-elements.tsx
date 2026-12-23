"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ElementCrop } from "@/components/lens/element-crop";
import { Measured } from "@/components/lens/measured";
import { Markup } from "@/components/markup";
import { CopyField } from "@/components/kit/form";

export type IssueElement = {
  html: string;
  selector: string;
  summary?: string;
  data?: Record<string, unknown>;
  state?: string;
  colorScheme?: string;
  box?: { x: number; y: number; w: number; h: number; pw: number; ph: number };
};

export function IssueElements({ elements, src, impact, total }: { elements: IssueElement[]; src: string | null; impact: string; total: number }) {
  const [index, setIndex] = useState(0);
  const element = elements[index];
  if (!element) return null;
  const move = (step: number) => setIndex((now) => (now + step + elements.length) % elements.length);
  return (
    <div className="stack">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13.5px] text-ink-3" aria-live="polite">
          Element {index + 1} of {elements.length}
          {total > elements.length && ` shown, ${total} in all`}
          {element.state && ` · Seen after: ${element.state}`}
          {element.colorScheme === "dark" && " · Dark mode"}
        </p>
        {elements.length > 1 && (
          <span className="flex gap-1">
            <button type="button" className="icon-action" aria-label="Previous element" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button type="button" className="icon-action" aria-label="Next element" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </span>
        )}
      </div>
      {src && element.box && <ElementCrop key={index} src={src} box={element.box} alt={`Capture of element ${index + 1}`} sev={impact} />}
      <Measured data={element.data} summary={element.summary} />
      {element.selector && <CopyField label="Selector" value={element.selector} />}
      <Markup key={"html-" + index} html={element.html} />
    </div>
  );
}

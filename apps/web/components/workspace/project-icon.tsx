"use client";

import * as Avatar from "@radix-ui/react-avatar";
import { Globe2 } from "lucide-react";
import { useState } from "react";

export function ProjectIcon({
  url,
  favicon,
  size = 16,
}: {
  url: string;
  favicon?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const origin = new URL(url).origin;
  const src = [
    favicon,
    origin + "/favicon.ico",
    origin + "/favicon.svg",
    origin + "/favicon.png",
  ].find((candidate) => candidate && !failed.includes(candidate));

  return (
    <Avatar.Root
      className="shrink-0"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {src && (
        <Avatar.Image
          key={src}
          src={src}
          alt=""
          className="project-icon"
          referrerPolicy="no-referrer"
          onLoadingStatusChange={(status) => {
            if (status === "error") setFailed((urls) => [...urls, src]);
          }}
        />
      )}
      <Avatar.Fallback asChild>
        <Globe2 className="text-ink-3" size={size} />
      </Avatar.Fallback>
    </Avatar.Root>
  );
}

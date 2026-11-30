"use client";

import { SearchIcon, XIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { useTranslation } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export interface SearchInputProps extends Omit<
  ComponentProps<"input">,
  "value" | "onChange" | "type"
> {
  value: string;
  onValueChange: (value: string) => void;
  label?: string;
}

export function SearchInput({
  value,
  onValueChange,
  label,
  placeholder,
  className,
  ...props
}: SearchInputProps) {
  const t = useTranslation();
  return (
    <div className={cn("relative w-full sm:max-w-xs", className)}>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder ?? t("common.search")}
        aria-label={label ?? placeholder ?? t("common.search")}
        className="pr-8 pl-9 [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onValueChange("")}
          aria-label={t("common.reset")}
          className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

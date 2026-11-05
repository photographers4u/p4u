"use client";

import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Heading,
  Link2,
  Minus,
  Plus,
  Trash2,
  Type,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  createBlock,
  DELIVERY_EMOJIS,
  deliveryBlockLabels,
} from "@/lib/delivery";
import { cn } from "@/lib/utils";
import {
  type DeliveryBlock,
  type DeliveryBlockType,
  deliveryBlockTypeValues,
  MAX_DELIVERY_BLOCKS,
} from "@/zod/schema/studio-delivery";

const blockIcons: Record<DeliveryBlockType, typeof Link2> = {
  heading: Heading,
  link: Link2,
  text: Type,
  divider: Minus,
};

export function DeliveryBlocksEditor({
  blocks,
  onChange,
}: {
  blocks: DeliveryBlock[];
  onChange: (blocks: DeliveryBlock[]) => void;
}) {
  const atLimit = blocks.length >= MAX_DELIVERY_BLOCKS;

  function update(index: number, block: DeliveryBlock) {
    onChange(blocks.map((current, i) => (i === index ? block : current)));
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function insertAfter(index: number, type: DeliveryBlockType) {
    const next = [...blocks];
    next.splice(index + 1, 0, createBlock(type));
    onChange(next);
  }

  return (
    <div className="space-y-3">
      {blocks.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-muted-foreground">
          No blocks yet. Add a link to your first film or gallery.
        </p>
      )}

      {blocks.map((block, index) => (
        <BlockCard
          key={block.id}
          block={block}
          isFirst={index === 0}
          isLast={index === blocks.length - 1}
          onChange={(next) => update(index, next)}
          onMove={(by) => move(index, by)}
          onDelete={() => onChange(blocks.filter((_, i) => i !== index))}
          onAddBelow={atLimit ? undefined : (type) => insertAfter(index, type)}
        />
      ))}

      <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
        {deliveryBlockTypeValues.map((type) => {
          const Icon = blockIcons[type];
          return (
            <Button
              key={type}
              type="button"
              variant="outline"
              size="sm"
              disabled={atLimit}
              onClick={() => onChange([...blocks, createBlock(type)])}
            >
              <Icon />
              {deliveryBlockLabels[type]}
            </Button>
          );
        })}
      </div>
      {atLimit && (
        <p className="text-xs text-muted-foreground">
          That's the maximum of {MAX_DELIVERY_BLOCKS} blocks for one page.
        </p>
      )}
    </div>
  );
}

function BlockCard({
  block,
  isFirst,
  isLast,
  onChange,
  onMove,
  onDelete,
  onAddBelow,
}: {
  block: DeliveryBlock;
  isFirst: boolean;
  isLast: boolean;
  onChange: (block: DeliveryBlock) => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  onAddBelow?: (type: DeliveryBlockType) => void;
}) {
  const Icon = blockIcons[block.type];
  const incomplete =
    block.enabled &&
    ((block.type === "link" && (!block.url || !block.label)) ||
      ((block.type === "heading" || block.type === "text") && !block.text));

  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white p-3 transition",
        !block.enabled && "opacity-60",
      )}
    >
      <div className="flex items-center gap-1">
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <Icon className="size-3.5" />
          {deliveryBlockLabels[block.type]}
        </span>
        {!block.enabled && (
          <span className="text-xs text-muted-foreground">· Hidden</span>
        )}
        {incomplete && (
          <span className="text-xs text-amber-600">
            · Not shown until filled in
          </span>
        )}
        <div className="ml-auto flex items-center">
          <IconButton
            label="Move up"
            disabled={isFirst}
            onClick={() => onMove(-1)}
          >
            <ArrowUp />
          </IconButton>
          <IconButton
            label="Move down"
            disabled={isLast}
            onClick={() => onMove(1)}
          >
            <ArrowDown />
          </IconButton>
          <IconButton
            label={block.enabled ? "Hide block" : "Show block"}
            onClick={() => onChange({ ...block, enabled: !block.enabled })}
          >
            {block.enabled ? <Eye /> : <EyeOff />}
          </IconButton>
          {onAddBelow && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Add block below"
                >
                  <Plus />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {deliveryBlockTypeValues.map((type) => (
                  <DropdownMenuItem
                    key={type}
                    onSelect={() => onAddBelow(type)}
                  >
                    Add {deliveryBlockLabels[type].toLowerCase()} below
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <IconButton label="Delete block" onClick={onDelete}>
            <Trash2 className="text-destructive" />
          </IconButton>
        </div>
      </div>

      {block.type !== "divider" && (
        <div className="mt-2.5 space-y-2">
          <BlockFields block={block} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function BlockFields({
  block,
  onChange,
}: {
  block: DeliveryBlock;
  onChange: (block: DeliveryBlock) => void;
}) {
  switch (block.type) {
    case "heading":
      return (
        <div className="flex gap-2">
          <select
            value={block.level}
            onChange={(event) =>
              onChange({
                ...block,
                level: Number(event.target.value) as 1 | 2 | 3,
              })
            }
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
            aria-label="Heading size"
          >
            <option value={1}>Large</option>
            <option value={2}>Medium</option>
            <option value={3}>Small</option>
          </select>
          <Input
            value={block.text}
            maxLength={120}
            placeholder="e.g. Haldi"
            onChange={(event) =>
              onChange({ ...block, text: event.target.value })
            }
          />
        </div>
      );
    case "text":
      return (
        <Textarea
          value={block.text}
          maxLength={1000}
          rows={3}
          placeholder="A note for your client"
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      );
    case "link":
      return (
        <>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="w-12 shrink-0 text-lg"
                  aria-label="Pick emoji"
                >
                  {block.emoji ?? "🔗"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56 p-2">
                <div className="grid grid-cols-5 gap-1">
                  {DELIVERY_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="rounded-md p-1.5 text-xl hover:bg-slate-100"
                      onClick={() => onChange({ ...block, emoji })}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                {block.emoji && (
                  <DropdownMenuItem
                    className="mt-1 justify-center"
                    onSelect={() => onChange({ ...block, emoji: null })}
                  >
                    Use default icon
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Input
              value={block.label}
              maxLength={80}
              placeholder="Label, e.g. Highlight film"
              onChange={(event) =>
                onChange({ ...block, label: event.target.value })
              }
            />
          </div>
          <Input
            type="url"
            inputMode="url"
            value={block.url}
            maxLength={1000}
            placeholder="https://drive.google.com/…"
            onChange={(event) =>
              onChange({ ...block, url: event.target.value })
            }
          />
          <Input
            value={block.description ?? ""}
            maxLength={160}
            placeholder="Description (optional)"
            onChange={(event) =>
              onChange({ ...block, description: event.target.value || null })
            }
          />
        </>
      );
    case "divider":
      return null;
  }
}

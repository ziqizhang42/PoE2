import { useId, useState } from "react";

import type { Variant } from "@poe2/rules";

import { Button } from "../../ui/button.tsx";
import { Modal } from "../../ui/modal.tsx";
import { ToggleChip } from "../../ui/toggle-chip.tsx";
import { HeadStartSlider } from "../variant-fields.tsx";
import { formatBoardSize, OFFERED_BOARD_SIZES, variantOfSize } from "../variant.ts";

const SECTION = "rounded-md border border-line bg-sunken px-4 py-4 sm:px-5";
const SECTION_TITLE = "font-display text-sm font-semibold text-ink";
const SECTION_NOTE = "mt-1 text-xs leading-relaxed text-ink-3";

/** The analysis board's size and Player 2's head start, saved together. */
export function BoardSettingsDialog({
  dialogId,
  variant,
  onSave,
  onDismiss,
}: {
  readonly dialogId?: string;
  readonly variant: Variant;
  readonly onSave: (variant: Variant) => void;
  readonly onDismiss: () => void;
}) {
  const titleId = useId();
  const sizeId = useId();
  const [draft, setDraft] = useState(variant);

  return (
    <Modal
      labelledBy={titleId}
      width="medium"
      panelClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      onDismiss={onDismiss}
      {...(dialogId === undefined ? {} : { panelId: dialogId })}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(draft);
        }}
      >
        <p className="mb-1 text-xs font-medium tracking-wide text-pen-2-text uppercase">
          Analysis board
        </p>
        <h2 id={titleId} className="font-display text-xl font-medium tracking-tight text-ink">
          Board settings
        </h2>

        <div className="mt-6 grid gap-3">
          <section
            aria-labelledby={sizeId}
            className={`${SECTION} flex flex-wrap items-center justify-between gap-4`}
          >
            <div>
              <h3 id={sizeId} className={SECTION_TITLE}>
                Board size
              </h3>
              <p className={SECTION_NOTE}>Each size keeps its own move tree.</p>
            </div>
            <div
              role="radiogroup"
              aria-labelledby={sizeId}
              className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
            >
              {OFFERED_BOARD_SIZES.map((size) => (
                <ToggleChip
                  key={size}
                  type="radio"
                  name={`${sizeId}-size`}
                  label={formatBoardSize(size)}
                  checked={draft.boardSize === size}
                  onChange={() => {
                    setDraft(variantOfSize(size));
                  }}
                />
              ))}
            </div>
          </section>

          <HeadStartSlider
            variant={draft}
            onChange={(handicapHalfPoints) => {
              setDraft({ ...draft, handicapHalfPoints });
            }}
          />
        </div>

        <div className="mt-6 flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button variant="quiet" onClick={onDismiss}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

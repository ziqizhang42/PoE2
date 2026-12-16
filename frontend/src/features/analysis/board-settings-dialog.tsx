import { useId, useState } from "react";

import { normalizeVariant, variantBase, type Variant } from "@poe2/rules";

import { Button } from "../../ui/button.tsx";
import { DIALOG_SECTION, DIALOG_SECTION_NOTE, DIALOG_SECTION_TITLE } from "../../ui/classes.ts";
import { Modal } from "../../ui/modal.tsx";
import { ToggleChip } from "../../ui/toggle-chip.tsx";
import { BaseField, HandicapSlider } from "../variant-fields.tsx";
import { ALL_BOARD_SIZES, formatBoardSize, variantOfSize } from "../variant.ts";
import { engineSupports, engineUnsupportedMessage } from "./engine-support.ts";

/**
 * The analysis board's size, Player 2's handicap and the base, saved
 * together. Every size and base the rules allow is offered, with a note when
 * the engine does not play the one chosen.
 */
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
  const baseId = useId();
  const [draft, setDraft] = useState(variant);

  return (
    <Modal
      labelledBy={titleId}
      width="medium"
      panelClassName="thin-scroll max-h-[calc(100dvh-2rem)] overflow-y-auto"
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
            className={`${DIALOG_SECTION} flex flex-wrap items-center justify-between gap-4`}
          >
            <div>
              <h3 id={sizeId} className={DIALOG_SECTION_TITLE}>
                Board size
              </h3>
              <p className={DIALOG_SECTION_NOTE}>Each size keeps its own move tree.</p>
            </div>
            <div
              role="radiogroup"
              aria-labelledby={sizeId}
              className="inline-flex gap-1 rounded-full border border-line bg-surface p-1"
            >
              {ALL_BOARD_SIZES.map((size) => (
                <ToggleChip
                  key={size}
                  type="radio"
                  name={`${sizeId}-size`}
                  label={formatBoardSize(size)}
                  checked={draft.boardSize === size}
                  onChange={() => {
                    setDraft(variantOfSize(size, variantBase(draft)));
                  }}
                />
              ))}
            </div>
          </section>

          <HandicapSlider
            variant={draft}
            onChange={(handicapHalfPoints) => {
              setDraft({ ...draft, handicapHalfPoints });
            }}
          />

          <BaseField
            idPrefix={baseId}
            base={variantBase(draft)}
            onChange={(base) => {
              setDraft(normalizeVariant({ ...draft, base }));
            }}
          />
        </div>

        <p aria-live="polite" className="mt-4 text-xs leading-relaxed text-ink-3">
          {engineSupports(draft) ? null : engineUnsupportedMessage(draft)}
        </p>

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

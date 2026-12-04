// Cross-project standard (skill app-scaffold, "3. Notificações + push/PWA"). SHARED WIDGET:
// byte-identical in every app that has the notifications module (guarded by
// `src/test/__tests__/shared-widgets-drift.test.ts`, see list-screen.md). Change it HERE, run
// `python3 rules.py --shared-apply`, then `python3 rules.py` to propagate.
// App path: frontend/src/components/notifications/NotificationPreferencesBoard.tsx.
import { PushPermissionCard } from "@/components/notifications/PushPermissionCard";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleCard } from "@/components/ui/toggle-card";
import {
  useNotificationPreferences,
  useUpdateNotificationPreference,
} from "@/hooks/useNotifications";
import type { NotificationPreferenceItem } from "@/types/notification";
import type { ReactNode } from "react";

/**
 * The whole "Preferências" body of the notifications module, as ONE compact board.
 *
 * WHY (user decision 2026-12-02, looking at nexarena `/notificacoes`): the screen had a
 * full-width device card and then one bordered card PER notification type, each with two big
 * "No app" / "No celular" toggles. In the user's words, in short: it takes space for nothing;
 * keep a one-page board with only buttons and small titles, no scrolling to switch things on
 * and off, and the general notifications button does not need 100% width. Four apps already had the
 * compact grid inline in the route; this file makes it the single fleet implementation.
 *
 * Rules encoded here (do not "improve" them back):
 * - ONE toggle per type, writing `inApp` and `push` together. Delivery to the phone is decided
 *   per DEVICE by `PushPermissionCard` (a push subscription belongs to a browser/phone), so a
 *   per-type "No celular" switch only duplicated that decision and doubled the screen.
 *   `checked` is `inApp || push` so a legacy row with a single flag on still reads as on; the
 *   first toggle normalises it.
 * - The device card sits in the SAME column template as the tiles, in a slot that spans 2
 *   columns from 2 columns up: full width on the phone and at 2 columns, 2/3 at 3, half at 4.
 *   It lines up with the tiles below and is never a 100%-wide bar on desktop.
 * - ONE column on the phone (below `@md/main`, ~448px of content). Backend labels are long
 *   ("Lembrete para retomar conversa sem resposta do contato"): in a 2-column phone grid they
 *   wrapped to 5 lines next to the On/Off chip and clipped short titles (nexarena visual QA
 *   2026-12-02). A single column keeps each tile at 1-2 lines for about the same total height.
 * - No per-type card, title or description: the label (sent by the backend) is the tile.
 * - No icon import: `PushPermissionCard` is per-app precisely because apps differ in icon
 *   library, and this file must stay identical everywhere.
 *
 * The columns respond to the shell's `@container/main` (useful width), never to the viewport.
 * Any other screen that edits notification preferences (e.g. a domain "Notificações" section)
 * renders this board with `types` instead of hand-building cards.
 */

/** Shared by the device row and the tile grid so the 2-column device slot aligns with tiles. */
const BOARD_GRID_CLASS =
  "grid grid-cols-1 gap-2 @md/main:grid-cols-2 @xl/main:grid-cols-3 @4xl/main:grid-cols-4";
/** Device slot: never `col-span-2` in the 1-column grid (it would add an implicit column). */
const DEVICE_SLOT_CLASS = "@md/main:col-span-2";
/** Placeholder tiles while the first load is in flight and the caller did not pass `types`. */
const LOADING_TILE_COUNT = 4;
/** Same footprint as a compact ToggleCard (`min-h-11`), so the board does not jump on load. */
const LOADING_TILE_CLASS = "h-11 rounded-lg";

export interface NotificationPreferencesBoardProps {
  /**
   * Show only these notification types. It is a FILTER: tiles keep the backend order (the
   * `/notifications/preferences` response is the one ordering in the app). Omit to show all.
   */
  types?: readonly string[];
  /**
   * Extra cells appended at the END of the tile grid, e.g. a disabled "WhatsApp · Em breve"
   * `ToggleCard size="compact"`. Each child is one grid cell.
   */
  children?: ReactNode;
}

export function NotificationPreferencesBoard({
  types,
  children,
}: NotificationPreferencesBoardProps) {
  const preferences = useNotificationPreferences();

  return (
    <div className="space-y-3">
      <div className={BOARD_GRID_CLASS}>
        <div className={DEVICE_SLOT_CLASS}>
          <PushPermissionCard />
        </div>
      </div>
      {preferences.data ? (
        <PreferenceTiles preferences={selectPreferences(preferences.data, types)}>
          {children}
        </PreferenceTiles>
      ) : preferences.isError ? (
        // A failed load is not an empty board: say so and offer the retry.
        <ErrorState
          size="compact"
          title="Não foi possível carregar as preferências"
          error={preferences.error}
          onRetry={() => void preferences.refetch()}
        />
      ) : (
        <LoadingTiles count={types?.length ?? LOADING_TILE_COUNT}>{children}</LoadingTiles>
      )}
    </div>
  );
}

function selectPreferences(
  preferences: NotificationPreferenceItem[],
  types: readonly string[] | undefined
): NotificationPreferenceItem[] {
  if (!types) return preferences;
  return preferences.filter((preference) => types.includes(preference.type));
}

function PreferenceTiles({
  preferences,
  children,
}: {
  preferences: NotificationPreferenceItem[];
  children?: ReactNode;
}) {
  const updatePreference = useUpdateNotificationPreference();
  // Busy per tile: the mutation variables tell which type is in flight. Passing `isPending` to
  // every tile would block (and visually restart) all of them on each click.
  const pendingType = updatePreference.isPending ? updatePreference.variables?.type : undefined;

  if (preferences.length === 0 && !children) return null;

  return (
    <section className="space-y-2" aria-label="Avisos">
      <h3 className="text-muted-foreground text-xs font-medium">Avisos</h3>
      <div className={BOARD_GRID_CLASS}>
        {preferences.map((preference) => (
          <ToggleCard
            key={preference.type}
            size="compact"
            title={preference.label}
            checked={preference.inApp || preference.push}
            onCheckedChange={(next) =>
              updatePreference.mutate({ ...preference, inApp: next, push: next })
            }
            busy={pendingType === preference.type}
            activeLabel="On"
            inactiveLabel="Off"
          />
        ))}
        {children}
      </div>
    </section>
  );
}

/** Skeletons plus the caller's static `children` (e.g. a disabled "Em breve" channel), so the
 *  extra tiles do not pop in after the first load. */
function LoadingTiles({ count, children }: { count: number; children?: ReactNode }) {
  return (
    <div className={BOARD_GRID_CLASS} aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={LOADING_TILE_CLASS} />
      ))}
      {children}
    </div>
  );
}

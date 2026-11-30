import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { askNotices, noticeState, onAppReturn, openNoticeSettings, phoneNotices } from "./native";

/** Back on the screen after this long counts as opening the app again: it asks again while notifications are off. */
const REOPEN_MS = 5 * 60_000;

/**
 * The app asks for notifications itself, every time it opens while they are off (30 Nov): with Android's own
 * "Allow notifications?" box while Android still shows it (Android 13 and newer, twice at most), else with this sheet,
 * whose Turn on opens the phone's notification settings for the app. Only in the Android app.
 */
export function NoticeAsk() {
  const [open, setOpen] = useState(false);
  // Android's box is on the screen now
  const busy = useRef(false);
  // Turn on opened the settings: look again when the app comes back
  const inSettings = useRef(false);

  useEffect(() => {
    if (!phoneNotices) return;
    let alive = true;
    const ask = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const state = await noticeState();
        if (!alive || !state || state.on) return;
        if (state.canAsk) {
          const asked = Date.now();
          const after = await askNotices();
          // "Don't allow" in Android's box: the app asks again the next time it opens. An answer too quick for a person
          // means Android did not show its box at all: this sheet instead.
          if (alive && after && !after.on && Date.now() - asked < 800) setOpen(true);
        } else setOpen(true);
      } finally {
        busy.current = false;
      }
    };
    const first = window.setTimeout(ask, 700);
    const stop = onAppReturn(async (away) => {
      if (inSettings.current) {
        inSettings.current = false;
        const state = await noticeState();
        if (alive && state?.on) {
          setOpen(false);
          toast.success("Notifications are on");
        }
        return;
      }
      if (busy.current) return;
      const state = await noticeState();
      if (!alive || !state) return;
      if (state.on) setOpen(false);
      else if (away >= REOPEN_MS) ask();
    });
    return () => {
      alive = false;
      window.clearTimeout(first);
      stop();
    };
  }, []);

  if (!phoneNotices) return null;

  const turnOn = async () => {
    inSettings.current = true;
    if (!(await openNoticeSettings())) {
      inSettings.current = false;
      toast.error("Open the phone's Settings, then Apps, Bike Surgeon, Notifications, and switch them on.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="cx-sheet cx-notice-sheet" showCloseButton={false}>
        <SheetHeader>
          <span className="cx-notice-icon" aria-hidden="true">
            <Bell />
          </span>
          <SheetTitle>Turn on notifications</SheetTitle>
          <SheetDescription>Bike Surgeon tells you on this phone when your service booking is confirmed or cancelled.</SheetDescription>
        </SheetHeader>
        <div className="cx-sheet-body">
          <p className="cx-notice-how">On the next screen, switch on notifications for Bike Surgeon.</p>
          <button type="button" className="cx-btn cx-btn-primary" onClick={turnOn}>
            Turn on
          </button>
          <button type="button" className="cx-btn cx-btn-quiet" onClick={() => setOpen(false)}>
            Not now
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

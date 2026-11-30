import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

export const isNative = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform();

export function prepareSystemBars() {
  if (platform === "android") StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
}

export function hideLaunchScreen() {
  if (isNative) SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {});
}

export function setStatusBarDark(dark: boolean) {
  if (isNative) StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
}

export function onHardwareBack(handler: () => void) {
  if (!isNative) return () => {};
  const listener = App.addListener("backButton", handler);
  return () => {
    listener.then((sub) => sub.remove());
  };
}

/** on: the phone shows the app's notifications; canAsk: Android can still show its own "Allow notifications?" box. */
export type NoticeState = { on: boolean; canAsk: boolean };

/** The app's own Android code (android/.../NoticePlugin.java): a notification on the phone, with no account or server. */
const Notice = registerPlugin<{
  show(options: { title: string; body: string }): Promise<{ shown: boolean }>;
  state(): Promise<NoticeState>;
  ask(): Promise<NoticeState>;
  openSettings(): Promise<{ opened: boolean }>;
}>("Notice");

/** Only the Android app shows phone notifications (the web preview and the tests have none). */
export const phoneNotices = platform === "android";

/** "Booking confirmed", "Booking cancelled": shown in the phone's notifications (Android; asks for the permission if needed). */
export function phoneNotice(title: string, body: string) {
  if (phoneNotices) Notice.show({ title, body }).catch(() => {});
}

/** Whether this phone shows the app's notifications (null outside the Android app). */
export function noticeState(): Promise<NoticeState | null> {
  return phoneNotices ? Notice.state().catch(() => null) : Promise.resolve(null);
}

/** Android's own "Allow notifications?" box while Android still shows it (Android 13 and newer); answers the state after it. */
export function askNotices(): Promise<NoticeState | null> {
  return phoneNotices ? Notice.ask().catch(() => null) : Promise.resolve(null);
}

/** The phone's notification settings for this app; false when they could not be opened. */
export function openNoticeSettings(): Promise<boolean> {
  return phoneNotices ? Notice.openSettings().then((result) => result.opened, () => false) : Promise.resolve(false);
}

/** Runs each time the app comes back on the screen (from the home screen, another app or the settings), with how long it was away. */
export function onAppReturn(handler: (awayMs: number) => void) {
  if (!isNative) return () => {};
  let left = 0;
  const pause = App.addListener("pause", () => {
    left = Date.now();
  });
  const resume = App.addListener("resume", () => {
    handler(left ? Date.now() - left : 0);
    left = 0;
  });
  return () => {
    pause.then((sub) => sub.remove());
    resume.then((sub) => sub.remove());
  };
}

export function leaveApp() {
  App.minimizeApp().catch(() => App.exitApp());
}

/** Picker-style ticks: call start when a drag begins, tick on every step, end when it lets go. */
export const haptic = {
  start() {
    if (isNative) Haptics.selectionStart().catch(() => {});
  },
  tick() {
    if (isNative) Haptics.selectionChanged().catch(() => {});
  },
  end() {
    if (isNative) Haptics.selectionEnd().catch(() => {});
  },
  /** One tick on its own, for switching tabs or pages. */
  select() {
    if (!isNative) return;
    Haptics.selectionStart()
      .then(() => Haptics.selectionChanged())
      .then(() => Haptics.selectionEnd())
      .catch(() => {});
  },
  tap() {
    if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  },
  edge() {
    if (isNative) Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  },
  done() {
    if (isNative) Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  },
};

export function hasOverlay() {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/** Closes the top sheet, dialog or viewer the same way the Escape key does. */
export function closeOverlay() {
  if (!hasOverlay()) return false;
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  return true;
}

export const store = {
  get(key: string) {
    try {
      return window.localStorage.getItem(`bs.${key}`);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(`bs.${key}`, value);
    } catch {
      // Storage can be unavailable; the app still works for this session.
    }
  },
};

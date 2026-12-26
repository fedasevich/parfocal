export const taskWindowName = "parfocal-study-task";

export const insideTaskWindow = () => {
  try {
    return window.name === taskWindowName;
  } catch {
    return false;
  }
};

const mapFlag = "studyMap";

export const showStudyMap = (shown: boolean) => {
  if (shown) document.documentElement.dataset[mapFlag] = "always";
  else delete document.documentElement.dataset[mapFlag];
};

export const studyMapAlways = () =>
  typeof document !== "undefined" && document.documentElement.dataset[mapFlag] === "always";

const barRoomProperty = "--study-bar-room";
const barGapPx = 24;

export const reserveRoomFor = (bar: HTMLElement) => {
  const root = document.documentElement;
  const measure = () => {
    root.style.setProperty(barRoomProperty, `${Math.ceil(bar.offsetHeight) + barGapPx}px`);
    root.dataset["studyBar"] = "";
  };
  const observer = new ResizeObserver(measure);
  observer.observe(bar);
  measure();
  return () => {
    observer.disconnect();
    delete root.dataset["studyBar"];
    root.style.removeProperty(barRoomProperty);
  };
};

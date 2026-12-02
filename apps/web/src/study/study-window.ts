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

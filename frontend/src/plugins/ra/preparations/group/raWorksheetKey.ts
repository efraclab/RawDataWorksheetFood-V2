// Holds the id of the worksheet that is currently open, so every RA group
// calculation in that worksheet can use the same automatic Sample Weight.
let currentKey = "";

export const setRaWorksheetKey = (key: unknown): void => {
  currentKey = String(key ?? "").trim();
};

export const getRaWorksheetKey = (): string => currentKey;
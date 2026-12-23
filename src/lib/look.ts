/**
 * Signboard colours a shop can pick from. A fixed set rather than a colour picker, because every
 * pair here is readable; tests/pure.test.ts checks the contrast.
 */
export const BOARDS = {
  yellow: { label: "Yellow", bg: "#ffd42a", ink: "#17181c" },
  orange: { label: "Orange", bg: "#ff8a1f", ink: "#17181c" },
  red: { label: "Red", bg: "#c8102e", ink: "#ffffff" },
  maroon: { label: "Maroon", bg: "#6b1230", ink: "#ffffff" },
  blue: { label: "Blue", bg: "#1646a8", ink: "#ffffff" },
  teal: { label: "Teal", bg: "#0b5f6b", ink: "#ffffff" },
  green: { label: "Green", bg: "#0b6b3a", ink: "#ffffff" },
  black: { label: "Black", bg: "#17181c", ink: "#ffffff" },
} as const;

export type Board = keyof typeof BOARDS;
export const boardOf = (name: string) => BOARDS[name as Board] ?? BOARDS.yellow;

import crypto from "node:crypto";

// Temporary passwords: easy to read out over the phone (no 0/O, 1/l/I look-alikes),
// always with an upper-case letter, a lower-case letter and a digit. Made with the
// secure random generator.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const pick = (chars) => chars[crypto.randomInt(chars.length)];

export const generateTemporaryPassword = (length = 10) => {
  const chars = [
    pick(UPPER),
    pick(LOWER),
    pick(DIGITS),
    ...Array.from({ length: length - 3 }, () => pick(UPPER + LOWER + DIGITS)),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

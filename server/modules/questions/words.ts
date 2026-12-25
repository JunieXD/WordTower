export function tokens(text: string) {
  return text.toLowerCase().match(/[a-z]+(?:[-'’][a-z]+)*/g) ?? [];
}

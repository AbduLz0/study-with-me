export const COURSE_COLORS = [
  { id: "blue", name: "Blue", value: "var(--accent)" }, { id: "lavender", name: "Lavender", value: "var(--lavender)" }, { id: "mint", name: "Mint", value: "var(--mint)" },
  { id: "peach", name: "Peach", value: "var(--peach)" }, { id: "rose", name: "Rose", value: "var(--rose)" }, { id: "sand", name: "Sand", value: "var(--sand)" },
];
export const courseColor = (id: string) => COURSE_COLORS.find((c) => c.id === id)?.value ?? "var(--accent)";
export const inkColor = (id: string) => `var(--draw-${id})`;

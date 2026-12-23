export const priorityNames = { URGENT: "Urgent", HIGH: "High", MEDIUM: "Medium", LOW: "Low" } as const;
export type Priority = keyof typeof priorityNames;

export const sourceLimit: number;
export function validateSource(source: unknown): {kind:'syntax';message:string;line?:number;column?:number}|null;


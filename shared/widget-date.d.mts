export type WidgetDateStyle = 'date' | 'time' | 'relative' | 'offset' | 'timer';
export function formatWidgetDate(value: string | number | Date, style: WidgetDateStyle, now?: number): string;

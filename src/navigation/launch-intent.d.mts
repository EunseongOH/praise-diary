export type LaunchIntent = { screen: 'write' } | null;
export declare function parseLaunchIntent(value: unknown, webPath?: string): LaunchIntent;

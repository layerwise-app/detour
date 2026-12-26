/** Server errors arrive as "[code] A sentence for people." */
export function readError(error: unknown): { code: string; text: string } {
  const message = error instanceof Error ? error.message : String(error);
  const m = /^\[(\w+)\] ([\s\S]*)$/.exec(message);
  if (m) return { code: m[1]!, text: m[2]! };
  if (error instanceof TypeError || /fetch|network|load failed/i.test(message))
    return { code: 'offline', text: 'No connection right now.' };
  return { code: 'unknown', text: 'Something went wrong on our side. Try again.' };
}

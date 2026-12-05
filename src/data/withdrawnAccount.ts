/** The account was closed. The app asks before starting again with nothing (rejoin). Kept apart from the Firebase code,
 * so the demo bundle never loads Firebase. */
export class WithdrawnAccount extends Error {
  readonly rejoin: () => Promise<void>;
  constructor(rejoin: () => Promise<void>) { super('withdrawn'); this.rejoin = rejoin; }
}

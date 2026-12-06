/**
 * Personal touches. Edit freely.
 *
 * Everything here ships in the public JavaScript bundle and the public GitHub repo,
 * so keep it to things you're happy for anyone to read.
 */

export const HER_NAME = 'Tajda';

export interface PersonalNote {
  id: string;
  /** Unlocks after this many levels won. */
  wins: number;
  title: string;
  body: string;
}

/** Each note unlocks after a number of won levels. Replace the [bracketed] text with your own. */
export const NOTES: PersonalNote[] = [
  { id: 'n1', wins: 1, title: 'Your first family home', body: 'Lets go Champ!' },
  { id: 'n2', wins: 5, title: 'Note two', body: '[Write your second note here]' },
  { id: 'n3', wins: 10, title: 'Note three', body: '[Write your third note here]' },
  { id: 'n4', wins: 20, title: 'Note four', body: '[Write your fourth note here]' },
  { id: 'n5', wins: 35, title: 'Note five', body: '[Write your fifth note here]' },
  { id: 'n6', wins: 50, title: 'Note six', body: '[Write your sixth note here]' },
  { id: 'n7', wins: 75, title: 'Note seven', body: '[Write your seventh note here]' },
  { id: 'n8', wins: 100, title: 'Note eight', body: '[Write your eighth note here]' },
  { id: 'n9', wins: 150, title: 'Note nine', body: '[Write your ninth note here]' },
  { id: 'n10', wins: 250, title: 'Note ten', body: '[Write your tenth note here]' },
];

/** Little greetings on the home screen. {name} becomes her name. */
export const GREETINGS = [
  'Hi {name}!',
  'The families missed you, {name}',
  'Ready, {name}?',
  'Hello again, {name}',
  'Welcome back, {name}',
];

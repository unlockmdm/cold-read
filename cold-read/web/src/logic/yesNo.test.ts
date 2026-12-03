import { describe, expect, it } from 'vitest';
import { parseYesNo } from './yesNo';

describe('parseYesNo', () => {
  it.each(["I'm good", "nah I'm good thanks", 'no thank you', "I'm fine thanks", 'maybe another time', 'not interested'])('hears a polite no: %s', (t) => {
    expect(parseYesNo(t)).toBe('no');
  });
  it.each(["yes I'm good to go", "okay", "sure I'm fine with that"])('still hears yes: %s', (t) => {
    expect(parseYesNo(t)).toBe('yes');
  });

  it.each([
    'yes', 'Yes!', 'yeah', 'yep', 'sure', 'okay', 'ok', 'of course', 'yes please', 'absolutely', "let's do it",
    'go ahead', 'I do', 'why not', "I don't mind", "yeah I'd love that", 'sure, why not', 'you have my permission',
    'no problem', 'alright', 'Yes you have my permission',
  ])('"%s" is yes', (t) => expect(parseYesNo(t)).toBe('yes'));

  it.each([
    'no', 'No.', 'nope', 'nah', 'not now', 'no thanks', "I don't want to", 'maybe later', "I don't think so", 'not today',
    'no I am good', 'pass',
  ])('"%s" is no', (t) => expect(parseYesNo(t)).toBe('no'));

  it.each(['', 'um', 'what', 'hello there', 'yes no', 'no yes', 'I am not sure okay no'])('"%s" is unclear, so she asks again', (t) =>
    expect(parseYesNo(t)).toBeNull(),
  );

  it('does not hear "no" inside other words', () => {
    expect(parseYesNo('I know')).toBeNull();
    expect(parseYesNo('nobody')).toBeNull();
    expect(parseYesNo('notice')).toBeNull();
  });
});

describe('misheard no', () => {
  it('reads a lone "know" as no', () => expect(parseYesNo('know')).toBe('no'));
  it('does not read "I know, yes" as no', () => expect(parseYesNo('I know, yes')).toBe('yes'));
});

import { describe, expect, it } from 'vitest';
import { extractName } from './nameListener';

describe('extractName', () => {
  it.each([
    ['Nish', 'Nish'],
    ['nish', 'Nish'],
    ['my name is Nish', 'Nish'],
    ["I'm Nish", 'Nish'],
    ['um, my name is Nish Verma', 'Nish Verma'],
    ['hi, it is Jaydon', 'Jaydon'],
    ['call me Sam', 'Sam'],
    ['type your name Nish', 'Nish'],
    ["what's your name Nish", 'Nish'],
    ['type or say your name now Priya', 'Priya'],
    ['hello there my name is Mary Ann', 'Mary Ann'],
    ["my name's O'Brien", "O'brien"],
  ])('"%s" -> %s', (heard, name) => expect(extractName(heard)).toBe(name));

  it('returns nothing when only fillers or her own question were heard', () => {
    expect(extractName("Let's get to know you, shall we? What's your name?")).toBe('');
    expect(extractName('um uh')).toBe('');
    expect(extractName('')).toBe('');
  });
});

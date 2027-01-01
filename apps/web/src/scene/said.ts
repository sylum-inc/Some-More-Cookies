/**
 * Something that has happened, in a few words.
 *
 * Just words, and it is what there was to hear or to feel, or what somebody is
 * called: nobody can see a name. What there was to see is `seen`. That is read
 * out to whoever is having the picture read to them, and never written over it.
 */
export type Said = string | { readonly seen: string };

/** With or without the brackets a caption has. */
export const seen = (what: string): Said => ({ seen: what.replace(/^\[|\]$/g, '') });

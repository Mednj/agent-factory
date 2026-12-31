// Every agent has a first name, always the same one for the same conversation.
import { hash } from './art.js';
const N = 'Ada Alma Amir Anouk Arlo Aya Basil Bea Bruno Cleo Coco Dara Diego Edda Elio Emi Enzo Esme Fay Felix Fern Gus Hana Hugo Ida Igor Ines Iris Ivo Jada Jonas Jules June Kai Kenza Kira Lena Leo Lila Lou Luca Lucie Mael Maya Mika Milo Mina Nadia Nico Nina Noor Olive Omar Oscar Otto Pablo Pia Priya Remi Rosa Ruby Sami Selma Simon Sofia Tara Theo Tom Uma Vera Viktor Wanda Yara Yuki Zara Zoe'.split(' ');
const bosses = new Set(); // conversations that belong to a floor's manager (goals.js)
export const setBosses = l => { bosses.clear(); for (const id of l) bosses.add(id); };
export const nameOf = a => bosses.has(a.id || a) ? 'Manager' : N[hash('n' + (a.id || a)) % N.length];

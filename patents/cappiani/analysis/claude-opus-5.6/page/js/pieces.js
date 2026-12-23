// What is in the case. Nos. 1 to 3 are the patent's own examples; `index` is how the printer set them.
// Nos. 4 to 73 are not in the patent: they are arias a singer could have owned in 1886, chosen to fill it.
const list = `
Che farò senza Euridice|Orfeo ed Euridice|Gluck|Clafero Orpheo
D’amor sull’ali rosee|Il trovatore|Verdi|D’Amor Sul’ah, Trovatore
Casta diva|Norma|Bellini|Casta Diva, Norma
Una voce poco fa|Il barbiere di Siviglia|Rossini
Ah! non credea mirarti|La sonnambula|Bellini
Qui la voce sua soave|I puritani|Bellini
Regnava nel silenzio|Lucia di Lammermoor|Donizetti
Ardon gl’incensi|Lucia di Lammermoor|Donizetti
O mio Fernando|La favorita|Donizetti
Una furtiva lagrima|L’elisir d’amore|Donizetti
Com’è bello|Lucrezia Borgia|Donizetti
Il segreto per esser felici|Lucrezia Borgia|Donizetti
Ah! fors’è lui|La traviata|Verdi
Addio del passato|La traviata|Verdi
Caro nome|Rigoletto|Verdi
La donna è mobile|Rigoletto|Verdi
Tacea la notte placida|Il trovatore|Verdi
Stride la vampa|Il trovatore|Verdi
Ernani, involami|Ernani|Verdi
Pace, pace, mio Dio|La forza del destino|Verdi
Ritorna vincitor|Aida|Verdi
O patria mia|Aida|Verdi
Celeste Aida|Aida|Verdi
Eri tu|Un ballo in maschera|Verdi
Sur mes genoux|L’Africaine|Meyerbeer
Ô paradis|L’Africaine|Meyerbeer
Ombre légère|Dinorah|Meyerbeer
Ah! mon fils|Le prophète|Meyerbeer
Roi du ciel|Le prophète|Meyerbeer
Nobles seigneurs, salut!|Les Huguenots|Meyerbeer
Robert, toi que j’aime|Robert le diable|Meyerbeer
Rachel, quand du Seigneur|La Juive|Halévy
Il va venir|La Juive|Halévy
Dich, teure Halle|Tannhäuser|Wagner
O du mein holder Abendstern|Tannhäuser|Wagner
Einsam in trüben Tagen|Lohengrin|Wagner
Traft ihr das Schiff|Der fliegende Holländer|Wagner
Leise, leise|Der Freischütz|Weber
Ozean, du Ungeheuer|Oberon|Weber
Abscheulicher!|Fidelio|Beethoven
Dove sono|Le nozze di Figaro|Mozart
Voi che sapete|Le nozze di Figaro|Mozart
Deh vieni, non tardar|Le nozze di Figaro|Mozart
Batti, batti|Don Giovanni|Mozart
Vedrai, carino|Don Giovanni|Mozart
Non mi dir|Don Giovanni|Mozart
Come scoglio|Così fan tutte|Mozart
Der Hölle Rache|Die Zauberflöte|Mozart
Ach, ich fühl’s|Die Zauberflöte|Mozart
Air des bijoux|Faust|Gounod
Le roi de Thulé|Faust|Gounod
Salut! demeure chaste et pure|Faust|Gounod
Je veux vivre|Roméo et Juliette|Gounod
Ô ma lyre immortelle|Sapho|Gounod
Connais-tu le pays|Mignon|Thomas
Je suis Titania|Mignon|Thomas
À vos jeux, mes amis|Hamlet|Thomas
Habanera|Carmen|Bizet
La fleur que tu m’avais jetée|Carmen|Bizet
Je dis que rien ne m’épouvante|Carmen|Bizet
Divinités du Styx|Alceste|Gluck
Ah! si la liberté|Armide|Gluck
Lascia ch’io pianga|Rinaldo|Handel
Di tanti palpiti|Tancredi|Rossini
Bel raggio lusinghier|Semiramide|Rossini
Selva opaca|Guglielmo Tell|Rossini
Assisa a piè d’un salice|Otello|Rossini
Suicidio!|La Gioconda|Ponchielli
Cielo e mar|La Gioconda|Ponchielli
L’altra notte in fondo al mare|Mefistofele|Boito
M’apparì|Martha|Flotow
The Last Rose of Summer|Martha|Flotow
Il est doux, il est bon|Hérodiade|Massenet`;
export const pieces = list.trim().split('\n').map((l, i) => { const [title, work, by, index] = l.split('|'); return { no: i + 1, title, work, by, index: index || `${title}, ${work}` }; });

// Where each number is ruled on the two tablets: [column, row].
export const tablets = {
  F: { from: 1, to: 31, columns: 3, rows: 11, width: 582, height: 258, head: 7.5, pitch: 21.84 },
  H: { from: 32, to: 73, columns: 3, rows: 14, width: 617, height: 339.8, head: 15.3, pitch: 21.84 },
};
export function rowAt(which, u, v) {                 // u, v from the top left, 0 to 1; gives a piece number or 0
  const t = tablets[which], c = Math.floor(u * t.columns), r = Math.floor((v * t.height - t.head) / t.pitch);
  if (r < 0 || r >= t.rows || c < 0 || c >= t.columns) return 0;
  const n = t.from + c * t.rows + r; return n <= t.to ? n : 0;
}

// The numbers written small on the steps of the pile share one picture, eight to a row.
export const numberGrid = { columns: 8, rows: 10, width: 128, height: 72 };
export const numberSize = [4.8, 2.7];
export function numberCell(n) { const g = numberGrid, i = n - 1, x = i % g.columns, y = Math.floor(i / g.columns); return [[x / g.columns, (x + 1) / g.columns], [1 - (y + 1) / g.rows, 1 - y / g.rows]]; }

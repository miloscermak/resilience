// Local sanity check for the scoring formula.
// Run: node scoring-test.mjs

import { QUESTIONS, computeScore, determineArchetype, QUADRANTS } from './src/questions.js';

let passed = 0;
let failed = 0;

function assert(label, condition, detail) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.log(`  ✗ ${label}  ${detail || ''}`);
    failed++;
  }
}

function section(name) {
  console.log(`\n# ${name}`);
}

function pickArchetypeAnswers(archetype) {
  // For each question, pick the option whose (dx, dy) most strongly pulls
  // toward the target archetype's quadrant.
  const want_high_x = archetype === 'external_actor' || archetype === 'external_acceptor';
  const want_high_y = archetype === 'internal_actor' || archetype === 'external_actor';
  const answers = {};
  for (const q of QUESTIONS) {
    let best = q.options[0];
    let best_score = -Infinity;
    for (const opt of q.options) {
      const sx = want_high_x ? opt.dx : -opt.dx;
      const sy = want_high_y ? opt.dy : -opt.dy;
      const s = sx + sy;
      if (s > best_score) {
        best_score = s;
        best = opt;
      }
    }
    answers[q.id] = best.code;
  }
  return answers;
}

section('Empty answers → center (50, 50)');
{
  const s = computeScore({});
  assert('x == 50', s.x === 50);
  assert('y == 50', s.y === 50);
  // At the (50,50) boundary, x>=50 && y>=50 is true → external_actor.
  // Boundary behavior is deterministic; documenting it here.
  assert('archetype at (50,50) boundary is external_actor (Mobilizér)',
    determineArchetype(s.x, s.y) === 'external_actor');
}

section('Pure Architekt picks → Vnitřní + Akce');
{
  const a = pickArchetypeAnswers('internal_actor');
  const s = computeScore(a);
  const arch = determineArchetype(s.x, s.y);
  console.log(`   pos = (${s.x}, ${s.y}), archetype = ${arch}`);
  assert('x < 50', s.x < 50, `got x=${s.x}`);
  assert('y >= 50', s.y >= 50, `got y=${s.y}`);
  assert('archetype = internal_actor', arch === 'internal_actor');
}

section('Pure Mudrc picks → Vnitřní + Akceptace');
{
  const a = pickArchetypeAnswers('internal_acceptor');
  const s = computeScore(a);
  const arch = determineArchetype(s.x, s.y);
  console.log(`   pos = (${s.x}, ${s.y}), archetype = ${arch}`);
  assert('x < 50', s.x < 50, `got x=${s.x}`);
  assert('y < 50', s.y < 50, `got y=${s.y}`);
  assert('archetype = internal_acceptor', arch === 'internal_acceptor');
}

section('Pure Mobilizér picks → Vnější + Akce');
{
  const a = pickArchetypeAnswers('external_actor');
  const s = computeScore(a);
  const arch = determineArchetype(s.x, s.y);
  console.log(`   pos = (${s.x}, ${s.y}), archetype = ${arch}`);
  assert('x >= 50', s.x >= 50, `got x=${s.x}`);
  assert('y >= 50', s.y >= 50, `got y=${s.y}`);
  assert('archetype = external_actor', arch === 'external_actor');
}

section('Pure Společník picks → Vnější + Akceptace');
{
  const a = pickArchetypeAnswers('external_acceptor');
  const s = computeScore(a);
  const arch = determineArchetype(s.x, s.y);
  console.log(`   pos = (${s.x}, ${s.y}), archetype = ${arch}`);
  assert('x >= 50', s.x >= 50, `got x=${s.x}`);
  assert('y < 50', s.y < 50, `got y=${s.y}`);
  assert('archetype = external_acceptor', arch === 'external_acceptor');
}

section('Clamp protection (extreme answers never exceed [0, 100])');
{
  // Construct artificial answers where every option has max-magnitude weight.
  const max_answers = {};
  for (const q of QUESTIONS) {
    const opt = q.options.reduce((best, o) => {
      return (Math.abs(o.dx) + Math.abs(o.dy)) > (Math.abs(best.dx) + Math.abs(best.dy)) ? o : best;
    });
    max_answers[q.id] = opt.code;
  }
  const s = computeScore(max_answers);
  assert('x in [0,100]', s.x >= 0 && s.x <= 100, `got x=${s.x}`);
  assert('y in [0,100]', s.y >= 0 && s.y <= 100, `got y=${s.y}`);
}

section('Inverse symmetry on binary questions');
{
  // For each binary question, the two options should sum to (0,0) on each
  // axis UNLESS the design is intentionally asymmetric (e.g. Q7 KDY/JAK
  // both pull Vnitřní because death is intimate either way).
  const asymmetric = new Set(['q7_when_or_how']); // documented design choices
  for (const q of QUESTIONS) {
    if (q.type !== 'binary') continue;
    if (asymmetric.has(q.id)) {
      console.log(`   ${q.id} — intentionally asymmetric, skipping`);
      continue;
    }
    const [a, b] = q.options;
    assert(`${q.id} mirrors on X`, a.dx + b.dx === 0, `${a.dx} + ${b.dx} != 0`);
    assert(`${q.id} mirrors on Y`, a.dy + b.dy === 0, `${a.dy} + ${b.dy} != 0`);
  }
}

section('Quadrant labels populated');
{
  for (const key of ['internal_actor', 'internal_acceptor', 'external_actor', 'external_acceptor']) {
    assert(`${key} has public_name`, !!QUADRANTS[key].public_name);
    assert(`${key} has diagonal`, !!QUADRANTS[key].diagonal);
  }
}

console.log(`\n--- ${passed} passed, ${failed} failed ---`);
process.exit(failed === 0 ? 0 : 1);

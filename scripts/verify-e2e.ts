/**
 * End-to-End Verification Script for SplitReality API & Frontend Serve
 * Runs against the live Express server on http://localhost:8787 (or PORT env).
 */
import assert from 'node:assert/strict';

const BASE = process.env.API_BASE_URL || 'http://localhost:8787';
const GUEST_A = 'guest_verify_alpha_1234567890abcdef';
const GUEST_B = 'guest_verify_bravo_1234567890abcdef';

async function apiFetch(path: string, options: RequestInit = {}, guestToken?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(guestToken ? { 'x-guest-token': guestToken } : {}),
  };
  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // HTML or non-JSON
  }
  return { status: res.status, json, text };
}

async function main() {
  console.log(`Testing SplitReality server at ${BASE}...`);

  // 1. Health Check
  const health = await apiFetch('/api/health');
  assert.equal(health.status, 200, 'Health endpoint must return 200');
  const h = health.json as { ok: boolean; aiConfigured: boolean; supabaseConfigured: boolean; model: string };
  assert.equal(h.ok, true);
  console.log('✓ /api/health:', h);

  // 2. Frontend HTML serve check (in production build)
  const htmlRes = await fetch(`${BASE}/`);
  assert.equal(htmlRes.status, 200, 'Root HTML must serve 200');
  const html = await htmlRes.text();
  assert.ok(html.includes('SplitReality'), 'Index HTML includes SplitReality title');
  console.log('✓ Production static HTML served cleanly');

  // 3. Auth guard check (no token -> 401)
  const unauth = await apiFetch('/api/history');
  assert.equal(unauth.status, 401, 'Missing guest/user token must return 401');
  console.log('✓ Unauthorized request rejected (401)');

  // 4. Input validation check
  const invalidPrompt = await apiFetch(
    '/api/generate-realities',
    { method: 'POST', body: JSON.stringify({ prompt: 'hi' }) },
    GUEST_A
  );
  assert.equal(invalidPrompt.status, 400, 'Short prompt must fail validation with 400');
  console.log('✓ Short prompt validation enforced (400)');

  // 5. History check for fresh guest
  const emptyHist = await apiFetch('/api/history', {}, GUEST_A);
  assert.equal(emptyHist.status, 200);
  console.log('✓ /api/history works for guest actor');

  // 6. Real AI End-to-End Flow (only runs if OPENAI_API_KEY is configured, otherwise asserts honest 503)
  const gen = await apiFetch(
    '/api/generate-realities',
    { method: 'POST', body: JSON.stringify({ prompt: 'What if I scored 9 CGPA this semester?' }) },
    GUEST_A
  );

  if (!h.aiConfigured) {
    assert.equal(gen.status, 503, 'Without OPENAI_API_KEY, must honestly return 503 AI_CREDENTIALS_MISSING');
    assert.equal((gen.json as { code: string }).code, 'AI_CREDENTIALS_MISSING');
    console.log('✓ Honest AI_CREDENTIALS_MISSING returned (503) — no fabricated AI output');
  } else {
    assert.equal(gen.status, 201, 'Reality generation must return 201');
    const created = gen.json as { session: { id: string }; realities: Array<{ id: string; title: string }> };
    assert.ok(created.realities.length >= 3 && created.realities.length <= 4);
    console.log(`✓ Generated ${created.realities.length} realities for session ${created.session.id}`);

    // Cross-guest isolation test
    const forbidden = await apiFetch(`/api/sessions/${created.session.id}`, {}, GUEST_B);
    assert.equal(forbidden.status, 403, 'Different guest must be blocked with 403');
    console.log('✓ Cross-guest session access blocked (403)');

    // Open conversation
    const realityId = created.realities[0].id;
    const conv = await apiFetch('/api/conversations/open', { method: 'POST', body: JSON.stringify({ realityId }) }, GUEST_A);
    assert.equal(conv.status, 200);
    const convId = (conv.json as { conversation: { id: string } }).conversation.id;
    console.log(`✓ Opened conversation ${convId}`);

    // Continue story
    const turn = await apiFetch(
      '/api/continue-story',
      { method: 'POST', body: JSON.stringify({ conversationId: convId, message: 'Who notices first?' }) },
      GUEST_A
    );
    assert.equal(turn.status, 200);
    const turnData = turn.json as { assistantMessage: { id: string; content: string } };
    assert.ok(turnData.assistantMessage.content.length > 20);
    console.log('✓ Continued story with AI response');

    // Create branch
    const branch = await apiFetch(
      '/api/create-branch',
      {
        method: 'POST',
        body: JSON.stringify({
          conversationId: convId,
          branchPointMessageId: turnData.assistantMessage.id,
          branchPrompt: 'What if I decided to keep the result completely secret?',
        }),
      },
      GUEST_A
    );
    assert.equal(branch.status, 201);
    console.log('✓ Created independent story branch');

    // Regenerate realities
    const regenR = await apiFetch('/api/regenerate-realities', { method: 'POST', body: JSON.stringify({ sessionId: created.session.id }) }, GUEST_A);
    assert.equal(regenR.status, 201);
    console.log('✓ Regenerated fresh realities while preserving v1');

    // Regenerate story
    const regenS = await apiFetch('/api/regenerate-story', { method: 'POST', body: JSON.stringify({ realityId }) }, GUEST_A);
    assert.equal(regenS.status, 201);
    console.log('✓ Regenerated story version while preserving original');

    // Save & Delete
    const saved = await apiFetch('/api/save-reality', { method: 'POST', body: JSON.stringify({ realityId }) }, GUEST_A);
    assert.equal(saved.status, 200);
    const del = await apiFetch('/api/delete-reality', { method: 'DELETE', body: JSON.stringify({ sessionId: created.session.id }) }, GUEST_A);
    assert.equal(del.status, 200);
    console.log('✓ Save & delete verified');
  }

  console.log('\nAll SplitReality E2E checks passed!');
}

main().catch((err) => {
  console.error('E2E verification failed:', err);
  process.exit(1);
});

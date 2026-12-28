#!/usr/bin/env node
/**
 * BookNest Environment Verification & Admin Provisioning Script
 *
 * Usage:
 *   node scripts/init-db.mjs --email vishwajit.patil@booknest.app --password <admin-password>
 * Or set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local / environment variables.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email' && argv[i + 1]) {
      out.email = argv[++i];
    } else if (arg === '--password' && argv[i + 1]) {
      out.password = argv[++i];
    } else if (arg === '--name' && argv[i + 1]) {
      out.name = argv[++i];
    } else if (arg === '--check-only') {
      out.checkOnly = true;
    }
  }
  return out;
}

async function main() {
  const rootDir = process.cwd();
  loadEnvFile(path.join(rootDir, '.env.local'));
  loadEnvFile(path.join(rootDir, '.env'));

  const args = parseArgs(process.argv.slice(2));
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const publicKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const serviceKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !publicKey) {
    console.error('[ERROR] Missing Supabase public environment variables.');
    console.error('Required: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY).');
    process.exit(1);
  }

  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    console.error(`[ERROR] NEXT_PUBLIC_SUPABASE_URL is not a valid URL: "${supabaseUrl}"`);
    process.exit(1);
  }

  console.log('[OK] Public Supabase environment variables verified.');

  if (!serviceKey) {
    console.error('[ERROR] Missing SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).');
    console.error('Add it to .env.local or your environment before provisioning the Admin account.');
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify database tables exist
  const requiredTables = [
    'users',
    'donors',
    'books',
    'donations',
    'borrow_requests',
    'book_exchanges',
  ];
  for (const table of requiredTables) {
    const { error } = await admin.from(table).select('*', { count: 'exact', head: true });
    if (error) {
      console.error(`[ERROR] Table "public.${table}" check failed: ${error.message}`);
      console.error('Run docs/supabase_schema.sql in Supabase Dashboard -> SQL Editor first.');
      process.exit(1);
    }
  }
  console.log('[OK] All 6 BookNest PostgreSQL tables verified.');

  if (args.checkOnly) {
    console.log('[DONE] Environment and schema check passed.');
    return;
  }

  let email = (args.email || process.env.ADMIN_EMAIL || 'vishwajit.patil@booknest.app')
    .trim()
    .toLowerCase();
  let password = (args.password || process.env.ADMIN_PASSWORD || '').trim();
  const adminName = (args.name || process.env.ADMIN_NAME || 'Vishwajit Patil').trim();

  if (!password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      const enteredEmail = (await rl.question(`Admin Email [${email}]: `)).trim().toLowerCase();
      if (enteredEmail) email = enteredEmail;
      password = (await rl.question('Admin Password (min 6 chars): ')).trim();
    } finally {
      rl.close();
    }
  }

  if (password.length < 6) {
    console.error('[ERROR] Admin password must be at least 6 characters.');
    process.exit(1);
  }

  const username = email.split('@')[0].replace(/[^a-z0-9._-]/g, '') || 'admin';
  const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });

  if (listErr) {
    console.error(`[ERROR] Failed to list Supabase Auth users: ${listErr.message}`);
    process.exit(1);
  }

  const existingAuth = (listData?.users || []).find(
    (u) => (u.email || '').toLowerCase() === email
  );

  let authUserId;
  if (existingAuth) {
    const { data: updated, error: updErr } = await admin.auth.admin.updateUserById(
      existingAuth.id,
      {
        password,
        email_confirm: true,
        user_metadata: { name: adminName, username, institution: 'BookNest Library HQ' },
        app_metadata: { role_type: 1 },
      }
    );
    if (updErr || !updated.user) {
      console.error(`[ERROR] Failed to update existing admin auth user: ${updErr?.message}`);
      process.exit(1);
    }
    authUserId = updated.user.id;
    console.log(`[OK] Updated existing Supabase Auth admin account (${email}).`);
  } else {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: adminName, username, institution: 'BookNest Library HQ' },
      app_metadata: { role_type: 1 },
    });
    if (createErr || !created.user) {
      console.error(`[ERROR] Failed to create admin auth user: ${createErr?.message}`);
      process.exit(1);
    }
    authUserId = created.user.id;
    console.log(`[OK] Created confirmed Supabase Auth admin account (${email}).`);
  }

  const { data: profile } = await admin
    .from('users')
    .select('id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (profile) {
    const { error: profUpdErr } = await admin
      .from('users')
      .update({
        name: adminName,
        email,
        institution: 'BookNest Library HQ',
        type: 1,
      })
      .eq('id', profile.id);
    if (profUpdErr) {
      console.error(`[ERROR] Failed to update public.users admin role: ${profUpdErr.message}`);
      process.exit(1);
    }
  } else {
    const { error: profInsErr } = await admin.from('users').insert({
      auth_user_id: authUserId,
      name: adminName,
      username,
      email,
      institution: 'BookNest Library HQ',
      type: 1,
    });
    if (profInsErr) {
      console.error(`[ERROR] Failed to insert public.users admin row: ${profInsErr.message}`);
      process.exit(1);
    }
  }

  console.log(`[DONE] Admin profile synchronized with role type=1 (Admin / Librarian) for ${email}.`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});

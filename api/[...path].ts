import { createApp } from '../server/index.js';

// Vercel invokes this Express application for requests under /api/*.
// The local Express listener remains enabled only when server/index.ts is run directly.
export default createApp();

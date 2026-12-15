// Local compile only. Use a child process so no persistent source flag or .env file is edited.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const env={...process.env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',KCL_LOCAL_MODE:'0',KCL_SHIORI_REPO_READ:'0',KCL_KAORI_REPO_READ:'0',KCL_YASURAGI_REPO_READ:'0',KCL_YASURAGI_GRADUAL_READ:'0',BLOB_READ_WRITE_TOKEN:'',SHIORI_PRIVATE_BLOB_READ_WRITE_TOKEN:'',SHIORI_PRIVATE_BLOB_TOKEN:'',OPENAI_API_KEY:''};
// Empty strings intentionally mask dotenv values in this child only.
console.log('Production compile: local/source switches off, Blob/OpenAI credentials masked for child process. No deploy.');
const run=spawnSync(process.execPath,[require.resolve('next/dist/bin/next'),'build'],{cwd:process.cwd(),env,stdio:'inherit'});
if(run.error){console.error(run.error.message);process.exitCode=1;}
else process.exitCode=run.status??1;

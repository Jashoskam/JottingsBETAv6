import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

async function run() {
  console.log('[Runner Setup] Checking for C/C++ compiler toolchain (gcc/g++)...');

  try {
    const { stdout: whichGcc } = await execAsync('which gcc');
    const gccPath = whichGcc.trim();
    const { stdout: verOut } = await execAsync('gcc --version');
    const firstLine = verOut.split('\n')[0];
    console.log(`[Runner Setup] ✓ GCC is installed and accessible at: ${gccPath}`);
    console.log(`[Runner Setup]   Version: ${firstLine}`);

    // Test a mini C compilation in memory / tmp
    const testCmd = `bash -c 'echo "int main(){return 0;}" | gcc -x c - -o /tmp/runner_test.bin && rm -f /tmp/runner_test.bin'`;
    await execAsync(testCmd);
    console.log('[Runner Setup] ✓ C compiler test execution succeeded.');
  } catch (err: any) {
    console.warn('[Runner Setup] ⚠️ GCC not found. Attempting pre-configuration...');
    try {
      await execAsync('DEBIAN_FRONTEND=noninteractive apt-get update -y -q && apt-get install -y -q --no-install-recommends gcc g++');
      const { stdout: verifiedPath } = await execAsync('which gcc');
      console.log(`[Runner Setup] ✓ Successfully installed GCC at: ${verifiedPath.trim()}`);
    } catch (installErr: any) {
      console.error('[Runner Setup] ❌ Failed to automatically install GCC:', installErr.message);
      console.error('[Runner Setup] Please run: sudo apt-get install -y gcc g++');
      process.exit(1);
    }
  }
}

run();

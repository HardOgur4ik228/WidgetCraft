import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const npm = process.env.npm_execpath;
if (process.platform !== 'win32' || !npm) throw new Error('Run npm run package:setup on Windows with the .NET 8 SDK.');

const run = (file, args) => execFileSync(file, args, { cwd: root, stdio: 'inherit' });
const node = process.execPath;
const filename = 'WidgetCraft-Setup-x64.exe';
const payload = join(root, 'release', 'standalone-payload', filename);
const output = join(root, 'release', 'standalone');

run(node, [npm, 'run', 'build']);
run(node, ['node_modules/electron-builder/cli.js', '--win', 'nsis', '--x64',
  '--config.directories.output=release/standalone-payload', '--config.nsis.createDesktopShortcut=always', '--publish', 'never']);
run('dotnet.exe', ['publish', 'desktop/installer/WidgetCraft.Setup.csproj', '-c', 'Release', '-r', 'win-x64',
  '--self-contained', 'true', '-o', 'release/standalone-build', '-p:PublishSingleFile=true',
  '-p:IncludeNativeLibrariesForSelfExtract=true', '-p:EnableCompressionInSingleFile=true',
  `-p:Version=${version}`, `-p:SetupPayload=${payload}`]);

mkdirSync(output, { recursive: true });
const installer = join(output, filename);
copyFileSync(join(root, 'release', 'standalone-build', filename), installer);
console.log(`${installer} (${statSync(installer).size.toLocaleString('en-US')} bytes)`);

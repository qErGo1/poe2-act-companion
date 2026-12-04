"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkForUpdates = checkForUpdates;
exports.applyZipUpdate = applyZipUpdate;
const RELEASES_API_URL = 'https://api.github.com/repos/qErGo1/poe2-act-companion/releases/latest';
const GENERIC_UPDATE_ERROR = 'Не удалось проверить обновления. Проверь интернет/VPN или попробуй позже.';
const INSTALLER_NOT_FOUND_ERROR = 'В релизе не найден установщик.';
function normalizeVersion(value) {
    return String(value ?? '')
        .trim()
        .replace(/^v/i, '');
}
function parseVersionParts(version) {
    const normalized = normalizeVersion(version);
    const coreVersion = normalized.split(/[+-]/, 1)[0] ?? '';
    return coreVersion.split('.').map((segment) => {
        const parsed = Number.parseInt(segment, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    });
}
function compareVersions(left, right) {
    const leftParts = parseVersionParts(left);
    const rightParts = parseVersionParts(right);
    const maxLength = Math.max(leftParts.length, rightParts.length, 3);
    for (let index = 0; index < maxLength; index += 1) {
        const leftPart = leftParts[index] ?? 0;
        const rightPart = rightParts[index] ?? 0;
        if (leftPart > rightPart) {
            return 1;
        }
        if (leftPart < rightPart) {
            return -1;
        }
    }
    return 0;
}
function isGitHubReleaseAsset(value) {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const asset = value;
    return (typeof asset.name === 'string' &&
        typeof asset.browser_download_url === 'string' &&
        (asset.size === undefined || typeof asset.size === 'number'));
}
function isGitHubReleaseResponse(value) {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const release = value;
    return (typeof release.tag_name === 'string' &&
        Array.isArray(release.assets) &&
        release.assets.every((asset) => isGitHubReleaseAsset(asset)));
}
function findInstallerAsset(assets) {
    const zip = assets.find((asset) => /overlay-ready\.zip$/i.test(asset.name))
        ?? assets.find((asset) => asset.name.toLowerCase().endsWith('.zip'));
    if (zip) {
        return zip;
    }
    const executableAssets = assets.filter((asset) => asset.name.toLowerCase().endsWith('.exe'));
    if (executableAssets.length === 0) {
        return null;
    }
    const preferredAsset = executableAssets.find((asset) => asset.name.toLowerCase().includes('setup'));
    return preferredAsset ?? executableAssets[0] ?? null;
}
function toErrorResult(currentVersion, message) {
    return {
        status: 'error',
        currentVersion,
        message
    };
}
function buildUpdateInfo(currentVersion, latestVersion, release, installerAsset) {
    const releaseName = typeof release.name === 'string' && release.name.trim()
        ? release.name.trim()
        : latestVersion;
    const releaseUrl = typeof release.html_url === 'string' && release.html_url.trim()
        ? release.html_url.trim()
        : `https://github.com/qErGo1/poe2-act-companion/releases/tag/${release.tag_name}`;
    return {
        currentVersion,
        latestVersion,
        releaseName,
        releaseUrl,
        downloadUrl: installerAsset.browser_download_url,
        body: typeof release.body === 'string' ? release.body.trim() : '',
        publishedAt: typeof release.published_at === 'string' ? release.published_at : undefined,
        assetName: installerAsset.name
    };
}
async function checkForUpdates(currentVersionInput) {
    const currentVersion = normalizeVersion(currentVersionInput);
    const requestUrl = `${RELEASES_API_URL}?t=${Date.now()}`;
    try {
        const response = await fetch(requestUrl, {
            headers: {
                Accept: 'application/vnd.github+json',
                'User-Agent': 'POE2 Act Companion Overlay'
            }
        });
        if (!response.ok) {
            return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
        }
        const payload = (await response.json());
        if (!isGitHubReleaseResponse(payload)) {
            return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
        }
        const latestVersion = normalizeVersion(payload.tag_name);
        const installerAsset = findInstallerAsset(payload.assets);
        if (!installerAsset) {
            return {
                status: 'error',
                currentVersion,
                latestVersion,
                message: INSTALLER_NOT_FOUND_ERROR
            };
        }
        if (compareVersions(latestVersion, currentVersion) > 0) {
            return {
                status: 'available',
                currentVersion,
                latestVersion,
                update: buildUpdateInfo(currentVersion, latestVersion, payload, installerAsset)
            };
        }
        return {
            status: 'none',
            currentVersion,
            latestVersion
        };
    }
    catch {
        return toErrorResult(currentVersion, GENERIC_UPDATE_ERROR);
    }
}

const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_child_process_1 = require("node:child_process");
const electron_1 = require("electron");
const UPDATE_ZIP_PREFIX = "https://github.com/qErGo1/poe2-act-companion/releases/download/";
function quotePs(value) {
    return "'" + String(value).replace(/'/g, "''") + "'";
}
async function downloadZipUpdate(url, onProgress) {
    if (typeof url !== "string" || !url.startsWith(UPDATE_ZIP_PREFIX) || !url.toLowerCase().split("?")[0].endsWith(".zip")) {
        throw new Error("Update file is not from this project.");
    }
    const dest = node_path_1.join(electron_1.app.getPath("temp"), "poe2-overlay-update.zip");
    const response = await fetch(url);
    if (!response.ok || !response.body) {
        throw new Error("Could not download the update.");
    }
    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    const file = node_fs_1.createWriteStream(dest);
    let transferred = 0;
    const started = Date.now();
    try {
        while (true) {
            const chunk = await reader.read();
            if (chunk.done) {
                break;
            }
            const buffer = Buffer.from(chunk.value);
            transferred += buffer.length;
            if (!file.write(buffer)) {
                await new Promise((resolve) => file.once("drain", resolve));
            }
            const seconds = Math.max(0.2, (Date.now() - started) / 1000);
            if (typeof onProgress === "function") {
                onProgress({
                    percent: total > 0 ? (transferred / total) * 100 : 0,
                    transferred,
                    total,
                    bytesPerSecond: transferred / seconds
                });
            }
        }
    }
    finally {
        await new Promise((resolve) => file.end(resolve));
    }
    if (transferred < 1000000) {
        throw new Error("The download stopped before the update file was complete.");
    }
    return dest;
}
function launchZipUpdate(dest) {
    const installDir = node_path_1.dirname(process.execPath);
    const script = node_path_1.join(electron_1.app.getPath("temp"), "poe2-overlay-update.ps1");
    const log = node_path_1.join(electron_1.app.getPath("temp"), "poe2-overlay-update.log");
    const ps = [
        "$ErrorActionPreference = 'Stop'",
        "$log = " + quotePs(log),
        "function Write-Log($m) { Add-Content -LiteralPath $log -Value ((Get-Date -Format o) + ' ' + $m) }",
        "try {",
        "  Write-Log 'waiting'",
        "  while (Get-Process -Id " + process.pid + " -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }",
        "  Start-Sleep -Seconds 1",
        "  $out = Join-Path $env:TEMP 'poe2-overlay-update-unpack'",
        "  if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }",
        "  Write-Log 'expanding'",
        "  Expand-Archive -LiteralPath " + quotePs(dest) + " -DestinationPath $out -Force",
        "  $inner = Join-Path $out 'POE2 Act Companion Overlay'",
        "  if (-not (Test-Path -LiteralPath $inner)) { $inner = $out }",
        "  Write-Log 'copying'",
        "  $copied = $false",
        "  for ($i = 0; $i -lt 20 -and -not $copied; $i++) {",
        "    try {",
        "      Copy-Item -Path (Join-Path $inner '*') -Destination " + quotePs(installDir) + " -Recurse -Force -ErrorAction Stop",
        "      $copied = $true",
        "    } catch {",
        "      Write-Log $_.Exception.Message",
        "      Start-Sleep -Seconds 1",
        "    }",
        "  }",
        "  if (-not $copied) { throw 'Could not replace the overlay files.' }",
        "  Write-Log 'starting'",
        "  Start-Process -FilePath " + quotePs(process.execPath),
        "  Write-Log 'done'",
        "} catch {",
        "  Write-Log $_.Exception.Message",
        "}"
    ].join("\r\n");
    node_fs_1.writeFileSync(script, ps, "utf8");
    const child = node_child_process_1.spawn("cmd.exe", ["/d", "/c", "start", "\"\"", "/min", "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
        detached: true,
        stdio: "ignore",
        windowsHide: true
    });
    child.unref();
}
async function applyZipUpdate(url, onProgress) {
    const dest = await downloadZipUpdate(url, onProgress);
    launchZipUpdate(dest);
    return dest;
}

//# sourceMappingURL=update-service.js.map
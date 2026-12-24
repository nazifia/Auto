const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const config = require("../src/config");
const logger = require("../src/utils/logger");

// A brief gap while the agent restarts used to surface in n8n as
// "The service refused the connection - perhaps it is offline". Watching the
// port and respawning src/server.js keeps `/run` available in the logged-in
// session without a second copy fighting for the port.
const RESTART_DELAY = 3000;

function probeHost(host) {

    if (!host || host === "0.0.0.0" || host === "localhost") {
        return "127.0.0.1";
    }

    if (host === "::") {
        return "::1";
    }

    return host;

}

function listening(port, host) {

    return new Promise(resolve => {

        const socket = net.connect({ port, host });

        socket.once("connect", () => {

            socket.destroy();

            resolve(true);

        });

        socket.once("error", () => {

            socket.destroy();

            resolve(false);

        });

    });

}

function startChild(entry, root) {

    // process.execPath, not "node": the Startup-folder cmd has a minimal PATH.
    const child = spawn(process.execPath, [entry], {
        cwd: root,
        stdio: "inherit",
        windowsHide: true
    });

    return child;

}

function waitForExit(child) {

    return new Promise(resolve => {

        child.once("exit", (code, signal) => {

            logger.warn(`Agent exited (code ${code}, signal ${signal}) — restarting in ${RESTART_DELAY / 1000}s.`);

            resolve();

        });

        child.once("error", error => {

            logger.error("Agent failed to start:", error.message);

            resolve();

        });

    });

}

async function supervise(options = {}) {

    const port = options.port ?? config.server.port;
    const host = probeHost(options.host ?? config.server.host);
    const root = options.root ?? path.join(__dirname, "..");
    const entry = options.entry ?? path.join(root, "src", "server.js");
    const delay = options.restartDelay ?? RESTART_DELAY;

    let stopping = false;
    let child = null;

    const stop = () => {

        stopping = true;

        if (child && !child.killed) {
            child.kill();
        }

    };

    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);

    while (!stopping) {

        if (await listening(port, host)) {

            // The service or a manual `npm run serve` already owns the port.
            // Keep watching so a gap after it exits is still covered.
            await new Promise(resolve => setTimeout(resolve, delay));

            continue;

        }

        logger.info(`Starting agent on http://${config.server.host}:${port}`);

        child = startChild(entry, root);

        await waitForExit(child);

        child = null;

        if (!stopping) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }

    }

    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);

}

if (require.main === module) {
    supervise();
}

module.exports = { supervise, listening, probeHost };

### 1. Local Language Model Setup 
1. Download and install the Ollama runtime for Windows from the official distribution page: https://ollama.com/download/windows. 
2. Open the Windows Command Prompt (cmd) or terminal and pull the required language model by executing:
```
ollama run qwen2.5:1.5b
```
3. Wait for the model weights to finish downloading and initializing before closing the prompt.

### 2. Source Code Acquisition
1. Navigate to the project's GitHub repository.
2. Download the src directory containing the SHUSH browser extension source files to a local directory.

### 3. Local Server Initialization (Required Per Session)
To allow the browser extension to communicate with the local Ollama server without Cross-Origin Resource Sharing (CORS) restrictions, the server must be initialized manually at the start of every system session or reboot:
1. Open the Windows Command Prompt `(cmd)` and execute the following commands sequentially:
```
set OLLAMA_ORIGINS="*"
ollama serve
```
2. Keep this terminal window open for the duration of the session; closing it will terminate the local inference server.

**Troubleshooting Port Conflicts:** If the server fails to initialize and returns the following socket binding error:
```
Error: listen tcp 127.0.0.1:11434: bind: Only one usage of each socket address (protocol/network address/port) is normally permitted.
```
1. Open the Windows **Task Manager** `(Ctrl + Shift + Esc).`
2. Locate and terminate all active **Ollama** background processes and application instances.
3. Return to the Command Prompt and re-run `set OLLAMA_ORIGINS="*"` followed by `ollama serve.` *(Note: You may need to repeat this termination process if the background service automatically restarts before you can claim the port).*

### 4. Browser Extension Installation
1. Launch Google Chrome and navigate to `chrome://extensions` (or select **Extensions > Manage Extensions** from the browser menu).
2. Enable **Developer mode** using the toggle switch in the top-right corner.
3. Click **Load unpacked** in the top-left corner.
4. Select the locally saved src directory containing the SHUSH extension files to complete the installation.
### 5. Post-Installation Usage Notes
- **Refreshing Active Tabs:** If browser tabs were already open prior to loading the extension, reload those pages for the extension scripts to inject properly.
- **Hard Reset:** If the extension remains unresponsive on an existing tab after a standard reload, perform a hard cache reset by pressing `Ctrl + F5.`


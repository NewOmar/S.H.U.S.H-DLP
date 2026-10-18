# S.H.U.S.H-DLP
A private repository for collaboration on the code of the S.H.U.S.H DLP system

# Notes before using
Before this works you need to do this in the cmd prompt and make sure you have qwen2.5:1.5b installed, also only tested on windows so only windows precautions for now

Before it works:
```
set OLLAMA_ORIGINS="*"
ollama serve
```
Then go task manager then manually end the ollama task and app
if it give you the
```
Error: listen tcp 127.0.0.1:11434: bind: Only one usage of each socket address (protocol/network address/port) is normally permitted.
```
Then just end the task again and run ollama serve, may need to do a few times

also if it doesnt seem to work on a previously opened tab just hard reset it using Ctrl + F5 for a hard browser reset

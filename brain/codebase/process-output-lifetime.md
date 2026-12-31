# Output from short-lived CLI sessions

`ProcessHandle` waits for the process concurrently with stream parsing. Go closes the readers returned by `Cmd.StdoutPipe` and `Cmd.StderrPipe` on `Wait`, which can lose every event from a fast child before the session starts. Keep the pipe readers under the dispatcher's ownership and close them after consumption.

`TestProcessOutputAfterExit` deliberately reads after `Done`. A passing Gemini fixture alone does not exercise this ordering reliably.

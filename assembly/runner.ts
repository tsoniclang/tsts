import "./program.js";
import { state as osState } from "@gotots/gostdlib/os.js";
import { GoString } from "@gotots/runtime/string-value.js";
import { main } from "./modules/github.com/microsoft/!type!script/tsc/cmd/tsc/main.js";

osState.Args = osState.Args.appendOne(GoString.empty, GoString.fromText("--singleThreaded"));
main();

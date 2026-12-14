import { GoChannel } from "@gotots/runtime/channel.js";
import { goInterfaceNonNil } from "@gotots/runtime/interface.js";
import { GoPanic } from "@gotots/runtime/panic.js";
import { RuntimeSlice } from "@gotots/runtime/slice.js";
import { GoString } from "@gotots/runtime/string-value.js";
import { allocatePointer, loadPointer } from "@tsonic/core/lang.js";
import type { Pointer } from "@tsonic/core/types.js";
import { BuildTask } from "../../modules/github.com/microsoft/!type!script/tsc/internal/execute/build/buildtask.js";
import { Orchestrator, OrchestratorResult } from "../../modules/github.com/microsoft/!type!script/tsc/internal/execute/build/orchestrator.js";
import { type Diagnostic, NewCompilerDiagnostic } from "../../packages/github.com/microsoft/!type!script/tsc/internal/ast/package.js";
import { BuildOptions, Tristate_IsTrue } from "../../packages/github.com/microsoft/!type!script/tsc/internal/core/package.js";
import { $state as diagnostics } from "../../packages/github.com/microsoft/!type!script/tsc/internal/diagnostics/package.js";
import {
  CommandLineResult,
  ExitStatusCancelled$constant,
  ExitStatusProjectReferenceCycle_OutputsSkipped$constant,
  Statistics,
} from "../../packages/github.com/microsoft/!type!script/tsc/internal/execute/tsc/package.js";
import { $goInterfaceAdapter$string } from "../../support/interface-adapters/language/scalars.js";
import type {
  $goInterface$Interface_Method_context$Deadline_void_to_Named_time$Time_bool_Method_context$Done_void_to_ReceiveChannelOf_Struct_void_Method_context$Err_void_to_Named_error_Method_context$Value_Interface_void_to_Interface_void as Context,
  $goInterface$Interface_void as DiagnosticArgument,
} from "../../support/interface-contracts.js";

type Task = Pointer<BuildTask> | undefined;
type Owner = Pointer<Orchestrator> | undefined;

function taskValue(task: Task): BuildTask {
  return loadPointer(task ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"));
}

function reportProjects(owner: Owner, order: RuntimeSlice<Task>): void {
  const report = Orchestrator.createBuilderStatusReporter(owner, undefined);
  let listing = "";
  for (let index = 0; index < order.sourceLength(); index++) {
    const config = taskValue(order.get(index)).config;
    listing += "\r\n    * " + Orchestrator.relativeFileName(owner, config).text();
  }
  const diagnostic = NewCompilerDiagnostic(
    diagnostics.Projects_in_this_build_Colon_0,
    RuntimeSlice.literal<DiagnosticArgument | undefined>([
      new $goInterfaceAdapter$string(GoString.fromText(listing)),
    ]),
  );
  (report ?? GoPanic.raiseRuntime("call of nil function"))(diagnostic);
}

/**
 * @go github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).buildOrCleanOrder
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*BuildTask).report
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*OrchestratorResult).report
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).buildOrCleanProject
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).computeScheduleOrder
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).createBuilderStatusReporter
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).createDiagnosticReporter
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).rangeTasks
 * @goUses github.com/microsoft/TypeScript/tsc/internal/execute/build#(*Orchestrator).relativeFileName
 */
export function buildOrCleanOrder(
  owner: Owner,
  context: Context | undefined,
  order: RuntimeSlice<Task>,
): Pointer<OrchestratorResult> | undefined {
  const result = allocatePointer(new OrchestratorResult(
    CommandLineResult.$zero(),
    RuntimeSlice.nil<Pointer<Diagnostic> | undefined>(),
    Statistics.$zero(),
    RuntimeSlice.nil<GoString>(),
  ));
  const summary = loadPointer(result);
  const ctx = goInterfaceNonNil(context);
  if (ctx.Err() !== undefined) {
    summary.Result.Status = ExitStatusCancelled$constant();
    return result;
  }
  const orchestrator = loadPointer(owner ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"));
  const command = loadPointer(orchestrator.opts.Command ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"));
  const options = BuildOptions.$storageOf(loadPointer(
    command.BuildOptions ?? GoPanic.raiseRuntime("invalid memory address or nil pointer dereference"),
  ));
  if (!Tristate_IsTrue(options.Clean) && Tristate_IsTrue(options.Verbose)) {
    reportProjects(owner, order);
  }
  if (Number(orchestrator.errors.sourceLength()) !== 0) {
    summary.Result.Status = ExitStatusProjectReferenceCycle_OutputsSkipped$constant();
    const report = Orchestrator.createDiagnosticReporter(owner, undefined);
    for (let index = 0; index < orchestrator.errors.sourceLength(); index++) {
      (report ?? GoPanic.raiseRuntime("call of nil function"))(orchestrator.errors.get(index));
    }
    summary.Errors = orchestrator.errors;
  } else {
    Statistics.$storageOf(summary.Statistics).Projects = Number(order.sourceLength());
    const schedule = Number(order.sourceLength()) === Number(orchestrator.order.sourceLength())
      ? orchestrator.scheduleOrder
      : Orchestrator.computeScheduleOrder(owner, ctx, order);
    if (ctx.Err() !== undefined) {
      summary.Result.Status = ExitStatusCancelled$constant();
      return result;
    }
    Orchestrator.rangeTasks(owner, schedule, (path, task) => {
      Orchestrator.buildOrCleanProject(owner, ctx, task, path);
    });
    for (let index = 0; index < order.sourceLength(); index++) {
      const task = order.get(index);
      const value = taskValue(task);
      GoChannel.receive(value.built);
      if (ctx.Err() === undefined) {
        BuildTask.build$report(task, owner, value.path, result);
      } else {
        value.result = undefined;
      }
    }
  }
  if (ctx.Err() !== undefined) {
    summary.Result.Status = ExitStatusCancelled$constant();
  } else {
    OrchestratorResult.build$report(result, owner);
  }
  return result;
}

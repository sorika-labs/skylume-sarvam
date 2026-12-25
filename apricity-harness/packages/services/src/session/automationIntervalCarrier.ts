import type {
  ApricityAutomationIntervalUnit,
  ApricityAutomationScheduleRule,
  ApricityAutomationUpdateParams,
} from "@apricity/shared";

/** 会话侧自定义重复 carrier 的受控上限；不要收紧管理页历史 scheduleRule 的领域上限。 */
const MAX_SESSION_AUTOMATION_INTERVAL = 200;

/** 会话侧自定义重复 carrier 配对、范围或互斥校验失败。 */
export class InvalidAutomationIntervalCarrierError extends Error {
  constructor(message: string) {
    super(`Invalid custom repeat input: ${message}`);
    this.name = "InvalidAutomationIntervalCarrierError";
  }
}

/**
 * 校验会话 Cron 工具与 UI 共用的 interval carrier。
 *
 * intervalUnit + interval 是受控输入，服务层必须再次校验，避免旧客户端或内部调用绕过
 * contract/protocol 后写入超出 UI 语义的间隔。`scheduleRule: null` 是 update 的显式清除
 * 语义，也不能与 carrier 混用，否则无法确定是新建规则还是清除规则。
 */
export function assertValidAutomationIntervalCarrier(input: {
  intervalUnit?: ApricityAutomationIntervalUnit;
  interval?: number;
  scheduleRule?: ApricityAutomationScheduleRule | null;
  relativeDelayMinutes?: number;
  recurring?: boolean;
  maxRuns?: number | null;
}): void {
  const { intervalUnit, interval, scheduleRule, relativeDelayMinutes, recurring, maxRuns } = input;
  if ((intervalUnit === undefined) !== (interval === undefined)) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit and interval must both be provided or both omitted",
    );
  }
  if (
    interval !== undefined &&
    (!Number.isInteger(interval) || interval < 1 || interval > MAX_SESSION_AUTOMATION_INTERVAL)
  ) {
    throw new InvalidAutomationIntervalCarrierError("interval must be an integer between 1 and 200");
  }
  if (intervalUnit !== undefined && relativeDelayMinutes !== undefined) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit is a recurring carrier and cannot be combined with one-shot relativeDelayMinutes",
    );
  }
  if (intervalUnit !== undefined && scheduleRule !== undefined) {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit carrier cannot be combined with an explicit scheduleRule",
    );
  }
  // carrier 的真实语义是无限循环；若放行 recurring=false 或 maxRuns，repository 会
  // 在首次派发后按一次性 / 有限任务结束，留下 scheduleRule 与生命周期模式相互矛盾的数据。
  if (intervalUnit !== undefined && recurring === false) {
    throw new InvalidAutomationIntervalCarrierError("intervalUnit carrier requires recurring=true");
  }
  if (intervalUnit !== undefined && typeof maxRuns === "number") {
    throw new InvalidAutomationIntervalCarrierError(
      "intervalUnit carrier cannot be combined with a finite maxRuns",
    );
  }
}

/** carrier 更新必须原子切换无限循环，避免 scheduleRule 与生命周期模式脱节。 */
export function forceIntervalCarrierRecurring(
  params: ApricityAutomationUpdateParams,
): ApricityAutomationUpdateParams {
  return { ...params, recurring: true, maxRuns: null };
}

export const EXTENSION_ID = "ojkbflogmbajhhgamjongpmlbpicioie";
export const CHAVE_MODO_LOCAL = "sismatbel:modo-operacao";

export type ModoOperacao = "troca" | "individual";

export type RespostaModo = {
  ok: boolean;
  modo?: ModoOperacao;
  version?: string;
  error?: string;
};

export function normalizarModoOperacao(valor: unknown): ModoOperacao {
  return valor === "individual" ? "individual" : "troca";
}

export function rotuloModoOperacao(modo: ModoOperacao) {
  return modo === "individual" ? "Acautelamento Individual" : "Troca de Munição";
}

export function lerModoLocal(): ModoOperacao {
  try {
    return normalizarModoOperacao(window.localStorage.getItem(CHAVE_MODO_LOCAL));
  } catch {
    return "troca";
  }
}

export function salvarModoLocal(modo: ModoOperacao) {
  try {
    window.localStorage.setItem(CHAVE_MODO_LOCAL, modo);
  } catch {
    // A extensão ainda guarda o modo mesmo se o navegador bloquear o armazenamento da página.
  }
}

type ChromeRuntime = {
  runtime?: {
    sendMessage: (
      extensionId: string,
      message: unknown,
      callback: (response?: RespostaModo) => void,
    ) => void;
    lastError?: { message?: string };
  };
};

/** A escolha só é confirmada depois que a extensão grava e devolve o mesmo modo. */
export function sincronizarModoExtensao(modo: ModoOperacao): Promise<RespostaModo> {
  return new Promise((resolve, reject) => {
    const runtime = (window as Window & { chrome?: ChromeRuntime }).chrome?.runtime;
    if (!runtime?.sendMessage) {
      reject(new Error("A extensão não está instalada ou ativa neste Chrome."));
      return;
    }
    runtime.sendMessage(EXTENSION_ID, { type: "SISMATBEL_MODO_SET", modo }, (response) => {
      if (runtime.lastError) {
        reject(new Error("A extensão não respondeu. Atualize-a e recarregue esta página."));
        return;
      }
      if (!response?.ok || response.modo !== modo) {
        reject(new Error(response?.error || "A extensão não confirmou o modo escolhido. Atualize para a versão mais recente."));
        return;
      }
      resolve(response);
    });
  });
}

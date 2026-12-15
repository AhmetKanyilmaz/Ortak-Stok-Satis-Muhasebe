import { type AiAssistantReply } from './entities';

export interface AskAiAssistantInput {
  readonly organizationId: string;
  readonly question: string;
}

export interface AiAssistantGateway {
  askQuestion(input: AskAiAssistantInput): Promise<AiAssistantReply>;
}

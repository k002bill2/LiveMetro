/**
 * emailService configuration Tests
 *
 * SendGrid is mocked at the package boundary. Params are read from process.env,
 * and the module is re-imported per test because the service keeps its
 * initialized state in a singleton.
 */
import type { emailService as EmailServiceInstance } from '../emailService';
import { NotificationType } from '../../types';

const mockSend = jest.fn();
const mockSetApiKey = jest.fn();
jest.mock('@sendgrid/mail', () => ({ send: mockSend, setApiKey: mockSetApiKey }));

const PARAM_NAMES = ['SENDGRID_API_KEY', 'SENDGRID_SENDER'] as const;
const originalEnv = PARAM_NAMES.map((name) => [name, process.env[name]] as const);

const loadService = async (apiKey: string, sender: string): Promise<typeof EmailServiceInstance> => {
  process.env.SENDGRID_API_KEY = apiKey;
  process.env.SENDGRID_SENDER = sender;
  jest.resetModules();
  return (await import('../emailService')).emailService;
};

describe('emailService configuration', () => {
  beforeEach(() => {
    mockSend.mockReset().mockResolvedValue([{ headers: { 'x-message-id': 'msg-1' } }]);
    mockSetApiKey.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    originalEnv.forEach(([name, value]) => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  });

  it.each([
    ['the sender is empty', 'test-key', '', 'SENDGRID_SENDER'],
    ['the API key is empty', '', 'sender@example.com', 'SENDGRID_API_KEY'],
  ])('does not send when %s', async (_label, apiKey, sender, missingParam) => {
    const service = await loadService(apiKey, sender);

    const result = await service.sendNotification('user@example.com', NotificationType.SERVICE_UPDATE, {});

    expect(result).toEqual({ success: false, error: 'Email service not configured' });
    expect(mockSend).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(missingParam));
  });

  it('sends from the configured sender', async () => {
    const service = await loadService('test-key', 'sender@example.com');

    const result = await service.sendNotification('user@example.com', NotificationType.SERVICE_UPDATE, {});

    expect(result).toEqual({ success: true, messageId: 'msg-1' });
    expect(mockSetApiKey).toHaveBeenCalledWith('test-key');
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        from: { email: 'sender@example.com', name: 'LiveMetro' },
      }),
    );
  });
});

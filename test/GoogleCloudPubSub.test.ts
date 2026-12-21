/* eslint-disable max-lines */
/* eslint-disable prefer-arrow/prefer-arrow-functions */
/* eslint-disable no-void */
import * as path from 'path';
import test, { ExecutionContext, registerCompletionHandler } from 'ava';
import * as sinon from 'sinon';
import { IAM } from '@google-cloud/pubsub/build/src/iam';
import { Subscription } from '@google-cloud/pubsub';

import { GCPubSub, PubSubFactory, Transport } from '../src';
import { ExtendedMessage } from '../src/GoogleCloudPubSub';

import { generateRandomTopicName } from './utils/tools';
import { TestUtils } from './utils/test-utils';

const Emulator = require('google-pubsub-emulator');

const projectId: string = 'algoan-test';

/**
 * Points the client library at throwaway, locally-generated credentials instead of
 * letting it fall back to Application Default Credentials. Without this, every
 * PubSub client created in these tests probes the GCE metadata server (unreachable
 * in CI/sandboxed environments) before falling back, adding ~3s per client and
 * making the suite flaky under load. See https://github.com/algoan/pubsub/pull/773
 */
process.env.GOOGLE_APPLICATION_CREDENTIALS = path.join(process.cwd(), 'test', 'fixtures', 'fake-service-account.json');
let ackSpy: sinon.SinonSpy;
let iamGetPolicyStub: sinon.SinonStub;
let iamSetPolicyStub: sinon.SinonStub;

let emulator: any;

// The @google-cloud/pubsub clients created across these tests keep gRPC channels open,
// which prevents the worker thread from exiting naturally once ava has finished
// reporting results. See https://github.com/avajs/ava/blob/main/docs/08-common-pitfalls.md
registerCompletionHandler(() => {
  process.exit();
});

test.before(async () => {
  emulator = new Emulator({
    project: projectId,
    debug: process.env.EMULATOR_DEBUG === 'true',
  });

  ackSpy = sinon.spy(ExtendedMessage.prototype, 'ack');
  iamGetPolicyStub = sinon.stub(IAM.prototype, 'getPolicy').resolves([{ bindings: [] }]);
  iamSetPolicyStub = sinon.stub(IAM.prototype, 'setPolicy').resolves([{}]);

  return emulator.start();
});

test.afterEach(() => {
  ackSpy.resetHistory();
  iamGetPolicyStub.resetHistory();
  iamSetPolicyStub.resetHistory();
});

test.after.always(async () => {
  iamGetPolicyStub.restore();
  iamSetPolicyStub.restore();
  return emulator.stop();
});

test('GPS001a - should properly emit and listen', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  });
  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateListenAndEmit((message) => {
    t.true(ackSpy.calledOnce);
    t.true(ackSpy.called);
    t.is(message.count, 0);
  });
});

test('GPS001b - should properly emit and listen with ordering key', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const orderingKey: string = 'key1';
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t, {
    options: {
      publishOptions: {
        messageOrdering: true,
      },
      messageOptions: {
        orderingKey,
      },
    },
  });

  await testUtils.validateListenAndEmit((message) => {
    t.true(ackSpy.calledOnce);
    t.true(ackSpy.called);
    t.is(message.orderingKey, orderingKey);
    t.is(message.count, undefined);
  });
});

test('GPS001c - should properly emit and listen with a prefix', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const topicsPrefix: string = 'pref';
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix,
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateListenAndEmit((message) => {
    t.true(ackSpy.calledOnce);
    t.true(ackSpy.called);
    t.is(message.count, 0);
  });
});

test('GPS001d - should properly emit, but not listen to the subscription', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateNotListeningAndEmit(topicName);

  t.pass('Test succeeded, because no message was received');
});

test('GPS001e - should properly emit and listen because wrong topic name to unsubscribe', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateNotListeningAndEmit('wrong_subscription_or_topic_name', true, (message) => {
    t.true(ackSpy.calledOnce);
    t.true(ackSpy.called);
    t.is(message.count, 0);
  });
});

test('GPS001f - should properly emit, but not listen to the subscription with a prefix', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      subscriptionsPrefix: 'my-prefix',
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateNotListeningAndEmit(topicName);

  t.pass('Test succeeded, because no message was received');
});

test('GPS001g - should properly emit, but not listen to the subscription with a custom name and a prefix', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const customSubscriptionName = 'completely-different-name';
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      subscriptionsPrefix: 'my-prefix',
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateNotListeningAndEmit(customSubscriptionName, false, undefined, {
    autoAck: true,
    subscriptionOptions: {
      name: customSubscriptionName,
    },
  });

  t.pass('Test succeeded, because no message was received');
});

test('GPS002 - should properly emit but the ack method is never called - no ack', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      namespace: 'test-app',
      environment: 'test',
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateListenAndEmit(
    (message) => {
      t.false(ackSpy.called);
      t.deepEqual(message.metadata, {
        namespace: 'test-app',
        environment: 'test',
      });
      t.is(message.count, 0);
    },
    {
      autoAck: false,
      subscriptionOptions: {
        sub: {
          streamingOptions: {
            maxStreams: 1,
          },
        },
      },
    },
  );
});

test('GPS002a - should properly emit and properly ack manually', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      namespace: 'test-app',
      environment: 'test',
    },
  });

  const testUtils = new TestUtils(pubSub, topicName, t);

  await testUtils.validateListenAndEmit(
    (message) => {
      t.false(ackSpy.called);
      message.ack();
      t.deepEqual(message.metadata, {
        namespace: 'test-app',
        environment: 'test',
      });
      t.is(message.count, 0);
    },
    {
      autoAck: false,
    },
  );
});

test('GPS003 - should add prefix to subscription and topic', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      subscriptionsPrefix: 'test-app',
    },
  });

  await pubsub.listen(topicName);

  const [isTopicExisting] = await pubsub.client.topic(`algoan+${topicName}`).exists();
  const [isSubcriptionExisting] = await pubsub.client.subscription(`test-app%${topicName}`).exists();

  t.true(isTopicExisting);
  t.true(isSubcriptionExisting);
});

test('GPS004 - should not add prefix to subscription and topic', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  });

  await pubsub.listen(topicName);

  const [isTopicExisting] = await pubsub.client.topic(`algoan+${topicName}`).exists();
  const [isSubcriptionExisting] = await pubsub.client.subscription(`test-app%${topicName}`).exists();
  const [isTopicExistingWithoutPrefix] = await pubsub.client.topic(topicName).exists();
  const [isSubcriptionExistingWithoutPrefix] = await pubsub.client.subscription(topicName).exists();

  t.false(isTopicExisting);
  t.false(isSubcriptionExisting);
  t.true(isTopicExistingWithoutPrefix);
  t.true(isSubcriptionExistingWithoutPrefix);
});

test('GPS005 - should add separator to subscription and topic', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      subscriptionsPrefix: 'test-app',
      subscriptionsSeparator: '-',
    },
  });

  await pubsub.listen(topicName);

  const [isTopicExisting] = await pubsub.client.topic(`algoan+${topicName}`).exists();
  const [isSubcriptionExisting] = await pubsub.client.subscription(`test-app-${topicName}`).exists();

  t.true(isTopicExisting);
  t.true(isSubcriptionExisting);
});

test('GPS006 - should not add separator to subscription and topic', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      subscriptionsPrefix: 'test-app',
    },
  });

  await pubsub.listen(topicName);

  const [isTopicExisting] = await pubsub.client.topic(`algoan+${topicName}`).exists();
  const [isSubcriptionExisting] = await pubsub.client.subscription(`test-app%${topicName}`).exists();

  t.true(isTopicExisting);
  t.true(isSubcriptionExisting);
});

test('GPS007 - should add separator to topic name', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  await pubsub.listen(topicName);

  const [isTopicExisting] = await pubsub.client.topic(`algoan-${topicName}`).exists();

  t.true(isTopicExisting);
});

test('GPS008 - should create subscription with a different name', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const customSubscriptionName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  await pubsub.listen(topicName, {
    options: {
      subscriptionOptions: {
        name: customSubscriptionName,
      },
    },
  });

  const [isTopicExisting] = await pubsub.client.topic(`algoan-${topicName}`).exists();
  const [isSubscriptionExisting] = await pubsub.client
    .topic(`algoan-${topicName}`)
    .subscription(customSubscriptionName)
    .exists();

  t.true(isTopicExisting);
  t.true(isSubscriptionExisting);
});

test('GPS009 - should not create a subscription or a topic', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  // Random: GPS008 and GPS009 run concurrently on the same emulator, a shared name makes GPS009 see GPS008's subscription
  const customSubscriptionName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  try {
    await pubsub.listen(topicName, {
      options: {
        subscriptionOptions: {
          name: customSubscriptionName,
        },
        topicOptions: {
          autoCreate: false,
        },
      },
    });

    t.fail('This promise is not supposed to be resolved, since the topic does not exist!');
  } catch (err) {
    t.is((err as any)?.details, 'Topic not found');
  }

  const [topics] = await pubsub.client.getTopics();
  const [subscriptions] = await pubsub.client.getSubscriptions();
  t.is(
    topics.find((topic) => topic.name === `projects/${projectId}/topics/${topicName}`),
    undefined,
  );
  t.is(
    subscriptions.find((sub) => sub.name === `projects/${projectId}/subscriptions/${customSubscriptionName}`),
    undefined,
  );
});

test('GPS010 - should use another topic name', async (t: ExecutionContext): Promise<void> => {
  const subscriptionName: string = generateRandomTopicName();
  const topicName: string = 'generateRandomTopicName';
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  await pubsub.listen(subscriptionName, {
    options: {
      topicName,
    },
  });

  const [isTopicExisting] = await pubsub.client.topic(topicName).exists();
  const [isSubscriptionExisting] = await pubsub.client.topic(topicName).subscription(subscriptionName).exists();

  t.true(isTopicExisting);
  t.true(isSubscriptionExisting);
});

test('GPS011 - should throw an error because the topic is not attached to the subscription', async (t: ExecutionContext): Promise<void> => {
  const subscriptionName: string = generateRandomTopicName();
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  const [[createdTopic], [secondTopic]] = await Promise.all([
    pubsub.client.createTopic(topicName),
    pubsub.client.createTopic('random_topic'),
  ]);
  await createdTopic.createSubscription(subscriptionName);

  try {
    await pubsub.listen(subscriptionName, {
      options: {
        topicName: secondTopic.name,
        topicOptions: {
          autoCreate: false,
        },
      },
    });

    t.fail('This promise is not supposed to be resolved, since the topic does not exist!');
  } catch (err) {
    t.is(
      (err as Error).message,
      `[@algoan/pubsub] The topic ${secondTopic.name} is not attached to this subscription (expects topic ${createdTopic.name})`,
    );
  }
});

test('GPS012 - should properly listen to the already created subscription', async (t: ExecutionContext): Promise<void> => {
  const subscriptionName: string = generateRandomTopicName();
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  const [createdTopic] = await pubsub.client.createTopic(topicName);
  await createdTopic.createSubscription(subscriptionName);

  await pubsub.listen(subscriptionName, {
    options: {
      topicName: createdTopic.name,
      topicOptions: {
        autoCreate: false,
      },
    },
  });

  const [isTopicExisting] = await pubsub.client.topic(topicName).exists();
  const [isSubscriptionExisting] = await pubsub.client.topic(topicName).subscription(subscriptionName).exists();

  t.true(isTopicExisting);
  t.true(isSubscriptionExisting);
});

test('GPS013 - should throw an error because the subscription is not created', async (t: ExecutionContext): Promise<void> => {
  const subscriptionName: string = generateRandomTopicName();
  const topicName: string = generateRandomTopicName();
  const pubsub: GCPubSub = PubSubFactory.create({
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
      topicsPrefix: 'algoan',
      topicsSeparator: '-',
    },
  });

  const [[createdTopic]] = await Promise.all([pubsub.client.createTopic(topicName)]);
  try {
    await pubsub.listen(subscriptionName, {
      options: {
        topicName: createdTopic.name,
        topicOptions: {
          autoCreate: false,
        },
        subscriptionOptions: {
          get: {
            autoCreate: false,
          },
        },
      },
    });

    t.fail('This promise is not supposed to be resolved, since the subscription does not exist!');
  } catch (err) {
    t.is(
      (err as Error).message,
      `[@algoan/pubsub] The subscription ${subscriptionName} is not found in topic projects/${projectId}/topics/${topicName}`,
    );
  }
});

const pubsubServiceAccount = 'serviceAccount:service-123456789@gcp-sa-pubsub.iam.gserviceaccount.com';

/**
 * The role each setPolicy call appended, in call order. grantIamRole appends its binding
 * last, so the tail of the bindings array identifies what that write was granting.
 */
function grantedRoles(stub: sinon.SinonStub): string[] {
  return stub.getCalls().map((call) => {
    const bindings = call.args[0]?.bindings as Array<{ role: string }> | undefined;

    return bindings?.[bindings.length - 1]?.role ?? '';
  });
}

/**
 * The error Pub/Sub returns when two callers update the same IAM policy at once.
 */
function abortedError(): Error {
  return Object.assign(new Error('There were concurrent policy changes.'), { code: 10 });
}

/**
 * Restores the default IAM stub behaviour shared by the rest of the suite.
 */
function resetIamStubBehaviour(): void {
  iamGetPolicyStub.resetBehavior();
  iamGetPolicyStub.resolves([{ bindings: [] }]);
  iamSetPolicyStub.resetBehavior();
  iamSetPolicyStub.resolves([{}]);
}

// Dead-letter tests share the IAM.prototype stubs and assert on their call counts, so they must not interleave.
test.serial(
  'GPS014a - should auto-create a per-subscription dead-letter topic named <subscriptionName>-deadletter',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      const iamGetCallCount = iamGetPolicyStub.callCount;
      const iamSetFirstCallArgs = iamSetPolicyStub.getCall(0)?.args;
      const authCalledOnce = authRequestStub.calledOnce;

      const [isSubExisting] = await pubsub.client.subscription(topicName).exists();
      const sanitizedSubName = topicName.replace(/[^a-zA-Z0-9\-_.~]/g, '-');
      const dltShortName = `${sanitizedSubName}-deadletter`;
      const [isDltTopicExisting] = await pubsub.client.topic(dltShortName).exists();
      const [isDrainSubExisting] = await pubsub.client.subscription(`${dltShortName}-sub`).exists();

      t.true(isSubExisting, 'subscription should be created');
      t.true(isDltTopicExisting, 'dead-letter topic should be auto-created per subscription');
      t.true(
        isDrainSubExisting,
        'drain subscription should be auto-created on dead-letter topic to prevent message loss',
      );
      t.true(authCalledOnce, 'should fetch project number for IAM setup');
      t.true(iamGetCallCount > 0, 'should get dead-letter topic IAM policy');

      const bindings = iamSetFirstCallArgs?.[0]?.bindings as Array<{ role: string; members: string[] }>;
      t.true(
        bindings?.some((b) => b.role === 'roles/pubsub.subscriber' && b.members.includes(pubsubServiceAccount)),
        'should grant subscriber role on the subscription before touching the shared dead-letter topic',
      );
      t.true(
        grantedRoles(iamSetPolicyStub).includes('roles/pubsub.publisher'),
        'should grant publisher role on dead-letter topic to Pub/Sub service account',
      );
    } finally {
      authRequestStub.restore();
      iamGetPolicyStub.resetHistory();
      iamSetPolicyStub.resetHistory();
    }
  },
);

test.serial(
  'GPS014i - should grant the subscriber role even when the dead-letter topic policy write keeps aborting',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    // A dead-letter topic shared by several subscriptions is written to concurrently, so every
    // caller but one is aborted. Before the subscription grant was moved first, that abort threw
    // and took the subscriber role with it, leaving dead-lettering silently broken.
    iamSetPolicyStub.callsFake(async (policy: any) => {
      const bindings = policy?.bindings as Array<{ role: string }> | undefined;

      if (bindings?.[bindings.length - 1]?.role === 'roles/pubsub.publisher') {
        throw abortedError();
      }

      return [{}];
    });

    try {
      await t.throwsAsync(pubsub.listen(topicName), undefined, 'an unrecoverable abort still surfaces');

      const roles = grantedRoles(iamSetPolicyStub);

      t.is(roles[0], 'roles/pubsub.subscriber', 'subscriber role is granted before the contended topic write');
      t.true(
        roles.filter((role) => role === 'roles/pubsub.publisher').length > 1,
        'an aborted topic policy write is retried rather than failing on the first attempt',
      );
    } finally {
      authRequestStub.restore();
      resetIamStubBehaviour();
    }
  },
);

test.serial(
  'GPS014j - should retry an aborted dead-letter topic policy write and succeed',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    let publisherAttempts = 0;
    iamSetPolicyStub.callsFake(async (policy: any) => {
      const bindings = policy?.bindings as Array<{ role: string }> | undefined;

      if (bindings?.[bindings.length - 1]?.role === 'roles/pubsub.publisher') {
        publisherAttempts++;

        if (publisherAttempts === 1) {
          throw abortedError();
        }
      }

      return [{}];
    });

    try {
      await t.notThrowsAsync(pubsub.listen(topicName), 'a retried abort is not fatal');

      t.is(publisherAttempts, 2, 'the aborted write is retried exactly once more');
      t.deepEqual(
        grantedRoles(iamSetPolicyStub),
        ['roles/pubsub.subscriber', 'roles/pubsub.publisher', 'roles/pubsub.publisher'],
        'subscriber first, then the topic write and its retry',
      );
    } finally {
      authRequestStub.restore();
      resetIamStubBehaviour();
    }
  },
);

test.serial(
  'GPS014k - should not write a policy when both dead-letter bindings already exist',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    // Re-reading the policy on every attempt is what makes concurrent callers converge: once one
    // of them has added the binding, the rest find it and stop instead of contending again.
    iamGetPolicyStub.resetBehavior();
    iamGetPolicyStub.resolves([
      {
        bindings: [
          { role: 'roles/pubsub.publisher', members: [pubsubServiceAccount] },
          { role: 'roles/pubsub.subscriber', members: [pubsubServiceAccount] },
        ],
      },
    ]);

    try {
      await pubsub.listen(topicName);

      t.true(iamGetPolicyStub.called, 'the policy is still read');
      t.true(iamSetPolicyStub.notCalled, 'no policy is written when both bindings are already present');
    } finally {
      authRequestStub.restore();
      resetIamStubBehaviour();
    }
  },
);

test.serial(
  'GPS014b - should skip dead-letter setup entirely when calling listen on an already-existing subscription',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      iamGetPolicyStub.resetHistory();
      iamSetPolicyStub.resetHistory();
      authRequestStub.resetHistory();

      await pubsub.listen(topicName);

      t.true(authRequestStub.notCalled, 'should not re-run IAM setup for an existing subscription');
      t.true(iamGetPolicyStub.notCalled, 'should not call getPolicy again for an existing subscription');
      t.true(iamSetPolicyStub.notCalled, 'should not call setPolicy again for an existing subscription');
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014l - should create the missing drain subscription for an existing subscription whose dead-letter policy was set outside the library',
  async (t: ExecutionContext): Promise<void> => {
    const threeDaysInSeconds = 259200;
    const topicName: string = generateRandomTopicName();
    const dltName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {
          drainSubscriptionOptions: {
            messageRetentionDuration: { seconds: threeDaysInSeconds },
          },
        },
      },
    });

    const [topic] = await pubsub.client.createTopic(topicName);
    await pubsub.client.createTopic(dltName);
    await topic.createSubscription(topicName, {
      deadLetterPolicy: {
        deadLetterTopic: `projects/${projectId}/topics/${dltName}`,
        maxDeliveryAttempts: 7,
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      const [drainSubs] = await pubsub.client.topic(dltName).getSubscriptions();
      const [subMetadata] = await pubsub.client.subscription(topicName).getMetadata();
      const [isAutoDltExisting] = await pubsub.client.topic(`${topicName}-deadletter`).exists();

      t.deepEqual(
        drainSubs.map((s) => s.name),
        [`projects/${projectId}/subscriptions/${dltName}-sub`],
        'the existing dead-letter topic should get exactly one drain subscription',
      );

      const [drainMetadata] = await drainSubs[0].getMetadata();

      t.is(Number(drainMetadata.messageRetentionDuration?.seconds), threeDaysInSeconds);
      t.is(subMetadata.deadLetterPolicy?.deadLetterTopic, `projects/${projectId}/topics/${dltName}`);
      t.is(subMetadata.deadLetterPolicy?.maxDeliveryAttempts, 7);
      t.false(isAutoDltExisting, 'no auto-derived dead-letter topic should be created');
      t.true(authRequestStub.notCalled);
      t.true(iamGetPolicyStub.notCalled);
      t.true(iamSetPolicyStub.notCalled);
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014o - should create the drain subscription without an expiration unless drainSubscriptionOptions overrides it',
  async (t: ExecutionContext): Promise<void> => {
    const defaultTopic: string = generateRandomTopicName();
    const overrideTopic: string = generateRandomTopicName();
    const sevenDays = { seconds: 604800 };
    const defaultPubSub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: { projectId, deadLetterOptions: {} },
    });
    const overridePubSub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: { drainSubscriptionOptions: { expirationPolicy: { ttl: sevenDays } } },
      },
    });

    const createSpy = sinon.spy(Subscription.prototype, 'create');
    const authRequestStubs = [defaultPubSub, overridePubSub].map((pubsub) =>
      sinon.stub(pubsub.client.auth, 'request').resolves({ data: { projectNumber: '123456789' } } as any),
    );

    try {
      await defaultPubSub.listen(defaultTopic);
      await overridePubSub.listen(overrideTopic);

      const drainCreateOptions = (topicName: string): any =>
        createSpy
          .getCalls()
          .find((call) => (call.thisValue as Subscription).name.endsWith(`${topicName}-deadletter-sub`))?.args[0];

      t.deepEqual(drainCreateOptions(defaultTopic)?.expirationPolicy, {});
      t.deepEqual(drainCreateOptions(overrideTopic)?.expirationPolicy, { ttl: sevenDays });
    } finally {
      createSpy.restore();
      authRequestStubs.forEach((stub) => stub.restore());
    }
  },
);

test.serial(
  'GPS014p - should warn instead of accepting a same-named subscription attached to another topic as the drain',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const dltName: string = generateRandomTopicName();
    const otherTopicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const [topic] = await pubsub.client.createTopic(topicName);
    await pubsub.client.createTopic(dltName);
    const [otherTopic] = await pubsub.client.createTopic(otherTopicName);
    await otherTopic.createSubscription(`${dltName}-sub`);
    await topic.createSubscription(topicName, {
      deadLetterPolicy: { deadLetterTopic: `projects/${projectId}/topics/${dltName}` },
    });

    const warnStub = sinon.stub((pubsub as any).logger, 'warn');

    try {
      await t.notThrowsAsync(pubsub.listen(topicName));

      const [drainSubs] = await pubsub.client.topic(dltName).getSubscriptions();
      const [collidingMetadata] = await pubsub.client.subscription(`${dltName}-sub`).getMetadata();

      t.true(warnStub.calledOnce, 'the collision should be reported');
      t.regex(String(warnStub.firstCall.args[0]?.err?.message), /is attached to/);
      t.is(drainSubs.length, 0);
      t.is(collidingMetadata.topic, `projects/${projectId}/topics/${otherTopicName}`);
    } finally {
      warnStub.restore();
    }
  },
);

test.serial(
  'GPS014m - should not create dead-letter resources for an existing subscription without a dead-letter policy',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const [topic] = await pubsub.client.createTopic(topicName);
    await topic.createSubscription(topicName);

    await pubsub.listen(topicName);

    const [subMetadata] = await pubsub.client.subscription(topicName).getMetadata();
    const [isAutoDltExisting] = await pubsub.client.topic(`${topicName}-deadletter`).exists();

    t.falsy(subMetadata.deadLetterPolicy?.deadLetterTopic);
    t.false(isAutoDltExisting);
  },
);

test.serial(
  'GPS014n - should still listen when the drain subscription of an existing subscription cannot be created',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const dltName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    const [topic] = await pubsub.client.createTopic(topicName);
    await pubsub.client.createTopic(dltName);
    await topic.createSubscription(topicName, {
      deadLetterPolicy: { deadLetterTopic: `projects/${projectId}/topics/${dltName}` },
    });

    const createStub = sinon
      .stub(Subscription.prototype, 'create')
      .rejects(Object.assign(new Error('7 PERMISSION_DENIED: User not authorized'), { code: 7 }));

    try {
      await t.notThrowsAsync(pubsub.listen(topicName));
      t.true(createStub.calledOnce, 'the drain subscription creation should have been attempted');
    } finally {
      createStub.restore();
    }
  },
);

test.serial(
  'GPS014d - should use per-subscription deadLetterTopicName override instead of auto-deriving',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const customDltName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {},
      },
    });

    await pubsub.client.createTopic(customDltName);

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName, {
        options: {
          subscriptionOptions: {
            deadLetterTopicName: customDltName,
          },
        },
      });

      const [isAutoDltExisting] = await pubsub.client.topic(`${topicName}-deadletter`).exists();
      const [isCustomDltExisting] = await pubsub.client.topic(customDltName).exists();

      t.false(isAutoDltExisting, 'auto-derived dead-letter topic should not be created');
      t.true(isCustomDltExisting, 'the custom dead-letter topic provided via subscriptionOptions should be used');
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014c - should not create dead-letter resources when deadLetterOptions is not set',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
      },
    });

    await pubsub.listen(topicName);

    const [isDltTopicExisting] = await pubsub.client.topic(`${topicName}-deadletter`).exists();

    t.false(isDltTopicExisting);
  },
);

test.serial(
  'GPS014e - should use shared dead-letter topic when deadLetterTopicName is set at instance level',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const sharedDltName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {
          deadLetterTopicName: sharedDltName,
        },
      },
    });

    await pubsub.client.createTopic(sharedDltName);

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      const [isAutoDltExisting] = await pubsub.client.topic(`${topicName}-deadletter`).exists();
      const [isSharedDltExisting] = await pubsub.client.topic(sharedDltName).exists();

      t.false(
        isAutoDltExisting,
        'auto-derived dead-letter topic should not be created when instance-level name is set',
      );
      t.true(isSharedDltExisting, 'shared dead-letter topic should be used');
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014f - should apply maxDeliveryAttempts when configured',
  async (t: ExecutionContext): Promise<void> => {
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {
          maxDeliveryAttempts: 10,
        },
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      const sanitizedSubName = topicName.replace(/[^a-zA-Z0-9\-_.~]/g, '-');
      const dltShortName = `${sanitizedSubName}-deadletter`;
      const sub = pubsub.client.subscription(topicName);
      const [subMetadata] = await sub.getMetadata();

      t.is(
        subMetadata.deadLetterPolicy?.maxDeliveryAttempts,
        10,
        'should apply the configured maxDeliveryAttempts to the subscription',
      );
      t.true(
        subMetadata.deadLetterPolicy?.deadLetterTopic?.includes(dltShortName),
        'should set the auto-derived dead-letter topic on the subscription',
      );
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014h - should apply drainSubscriptionOptions to the auto-created dead-letter drain subscription',
  async (t: ExecutionContext): Promise<void> => {
    const thirtyOneDaysInSeconds = 2678400;
    const topicName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {
          drainSubscriptionOptions: {
            messageRetentionDuration: { seconds: thirtyOneDaysInSeconds },
          },
        },
      },
    });

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    try {
      await pubsub.listen(topicName);

      const sanitizedSubName = topicName.replace(/[^a-zA-Z0-9\-_.~]/g, '-');
      const dltShortName = `${sanitizedSubName}-deadletter`;
      const drainSub = pubsub.client.subscription(`${dltShortName}-sub`);
      const [drainMetadata] = await drainSub.getMetadata();

      t.is(
        Number(drainMetadata.messageRetentionDuration?.seconds),
        thirtyOneDaysInSeconds,
        'should apply the configured messageRetentionDuration to the drain subscription',
      );
    } finally {
      authRequestStub.restore();
    }
  },
);

test.serial(
  'GPS014g - should not duplicate IAM bindings when two subscriptions share the same dead-letter topic',
  async (t: ExecutionContext): Promise<void> => {
    const topicName1: string = generateRandomTopicName();
    const topicName2: string = generateRandomTopicName();
    const sharedDltName: string = generateRandomTopicName();
    const pubsub: GCPubSub = PubSubFactory.create({
      transport: Transport.GOOGLE_PUBSUB,
      options: {
        projectId,
        deadLetterOptions: {
          deadLetterTopicName: sharedDltName,
        },
      },
    });

    await pubsub.client.createTopic(sharedDltName);

    const authRequestStub = sinon.stub(pubsub.client.auth, 'request').resolves({
      data: { projectNumber: '123456789' },
    } as any);

    const serviceAccount = 'serviceAccount:service-123456789@gcp-sa-pubsub.iam.gserviceaccount.com';
    const existingBinding = { role: 'roles/pubsub.publisher', members: [serviceAccount] };

    let getPolicyCallCount = 0;
    iamGetPolicyStub.callsFake(() => {
      getPolicyCallCount += 1;
      const bindings = getPolicyCallCount > 1 ? [existingBinding] : [];
      return Promise.resolve([{ bindings }]);
    });

    try {
      await pubsub.listen(topicName1);

      const setCallCountAfterFirst = iamSetPolicyStub.callCount;
      iamSetPolicyStub.resetHistory();

      await pubsub.listen(topicName2);

      t.true(setCallCountAfterFirst > 0, 'should set IAM policy for first subscription');
      t.true(
        iamSetPolicyStub.callCount === 1,
        'should only call setPolicy once (for the subscription IAM), not again for the already-bound topic',
      );
    } finally {
      authRequestStub.restore();
      iamGetPolicyStub.callsFake(() => Promise.resolve([{ bindings: [] }]));
    }
  },
);

test('GPS015 - should handle concurrent subscription creation without failing on ALREADY_EXISTS', async (t: ExecutionContext): Promise<void> => {
  const topicName: string = generateRandomTopicName();
  const pubSubOptions = {
    transport: Transport.GOOGLE_PUBSUB,
    options: {
      projectId,
    },
  };
  const pubSubA: GCPubSub = PubSubFactory.create(pubSubOptions);
  const pubSubB: GCPubSub = PubSubFactory.create(pubSubOptions);

  await pubSubA.client.createTopic(topicName);

  await Promise.all([
    pubSubA.listen(topicName, {
      onMessage: () => {},
      options: { autoAck: true },
    }),
    pubSubB.listen(topicName, {
      onMessage: () => {},
      options: { autoAck: true },
    }),
  ]);

  const [isSubscriptionExisting] = await pubSubA.client.subscription(topicName).exists();
  t.true(isSubscriptionExisting, 'subscription should exist after concurrent listen calls');
});
